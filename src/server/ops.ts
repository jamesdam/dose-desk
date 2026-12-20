import { appendFileSync } from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { isCalendarDate } from '../data/child.ts';
import { logFile, type LogEvent } from '../agent/log.ts';
import { leaks } from '../agent/mask.ts';
import { qualityOf } from '../data/quality.ts';
import { approvalsFrom } from '../decide/approvals.ts';
import { InputError } from '../decide/inputs.ts';
import { POLICIES } from '../knowledge/policies.ts';
import { ALIASES, PRODUCTS, type Alias } from '../knowledge/products.ts';
import { RULES } from '../knowledge/rules.ts';
import { assessByCode, readIdentity } from '../run.ts';
import { bodyOf, declaresJson, TooLarge } from './api.ts';
import type {
  ApprovalRecord,
  Assessment,
  CaseList,
  CaseStatus,
  HeldReason,
  IsoDate,
  KnowledgeEntry,
  KnowledgeItem,
  KnowledgeRef,
  OpsPayload,
  Quality,
  Rule,
} from '../types.ts';

const STATUSES: readonly CaseStatus[] = ['settled', 'needs_review', 'escalated'];

/** Illustrative minutes per case, not measured (QUESTIONS.md, spec 009): week 1 discovery times real cases to replace them. */
const MINUTES: Readonly<Record<CaseStatus, number>> = { settled: 5, needs_review: 20, escalated: 30 };

const PROBLEMS = ['possibleDuplicates', 'possibleConflicts', 'missingLot', 'unknownProducts', 'twoReadings', 'unreadDates', 'leads'] as const;

type Row = { readonly case: string; readonly clinic: string; readonly visit: IsoDate };

/** Boundary check on `index.json`, the S5a case list: a missing or malformed row fails loudly. */
export async function readIndex(cases: string): Promise<Row[]> {
  const rows: unknown = JSON.parse(await readFile(join(cases, 'index.json'), 'utf8'));
  const valid = (row: unknown) => {
    const { case: id, clinic, visit } = (row ?? {}) as Record<string, unknown>;
    return typeof id === 'string' && typeof clinic === 'string' && isCalendarDate(visit);
  };
  if (!Array.isArray(rows) || rows.length === 0 || !rows.every(valid))
    throw new Error(`${join(cases, 'index.json')} must list at least one { case, clinic, visit }, each visit a real YYYY-MM-DD date`);
  return rows as Row[];
}

/**
 * A case is settled only with nothing to review and no possible same dose for a person to confirm (invariant 5). The
 * evaluation places each case in the queue with it too (spec 010, decision 3).
 */
export function statusOf(assessment: Assessment): CaseStatus {
  if (assessment.kind !== 'assessed') return 'escalated';
  const review = [...assessment.verdicts, ...assessment.plan].some((item) => item.status === 'needs_review');
  return review || (assessment.proposedLinks ?? []).length > 0 ? 'needs_review' : 'settled';
}

/** The reasons a held case is held, from its assessment. */
function reasonsOf(assessment: Assessment): HeldReason[] {
  if (assessment.kind !== 'assessed') return [{ reason: assessment.reason }];
  const unsupported = assessment.entries.flatMap((entry) => ('status' in entry ? [entry] : []));
  return [
    ...((assessment.proposedLinks ?? []).length > 0 ? [{ reason: 'possible_same_dose' } as const] : []),
    ...unsupported.flatMap((entry) =>
      entry.awaitingApproval ? [{ reason: 'awaiting_approval', item: entry.awaitingApproval, kind: 'mapping' } as const] : [],
    ),
    ...(unsupported.some((entry) => entry.awaitingApproval === undefined) ? [{ reason: 'unknown_product' } as const] : []),
    ...(assessment.awaitingApproval ?? []).map((item) => ({ reason: 'awaiting_approval', item, kind: item.id in ALIASES ? 'mapping' : 'rule' }) as const),
    ...(assessment.question ? [{ reason: 'date_question' } as const] : []),
  ];
}

/** How reasons held by as many cases are ordered: what stops a case first, then what a person can settle, rules by id. */
const TIES = ['escalated', 'possible_same_dose', 'mapping', 'unknown_product', 'rule', 'date_question'];
const tieOrder = (held: HeldReason) =>
  held.reason === 'awaiting_approval' ? `${TIES.indexOf(held.kind)} ${held.item.id}` : `${Math.max(0, TIES.indexOf(held.reason))} ${held.reason}`;

/** What the model said when it proposed a name, for the medical lead to weigh; a curated name has none. */
function proposalOf(item: KnowledgeRef) {
  const aliases: readonly Alias[] = Object.values(ALIASES);
  const alias = aliases.find(({ key }) => key.id === item.id);
  if (alias?.proposal === undefined) return {};
  const { reason, evidence } = alias.proposal;
  const product = PRODUCTS[alias.product.id];
  return { proposal: { by: 'model' as const, product: product.key.id, antigens: product.antigens, reason, evidence, lines: evidence.length } };
}

/** Every rule, product, name and policy, in the tables' order, each with the cases it holds while proposed (spec 018). */
function knowledgeList(held: readonly (HeldReason & CaseList)[]): KnowledgeEntry[] {
  const holds = (item: KnowledgeRef) =>
    held.find((reason) => reason.reason === 'awaiting_approval' && reason.item.id === item.id && reason.item.version === item.version)?.count ?? 0;
  const entry = (kind: KnowledgeEntry['kind'], item: KnowledgeItem): KnowledgeEntry =>
    item.status === 'approved'
      ? { item: item.key, kind, status: 'approved', note: item.approval.basis, cites: [...new Set(item.sources.map(({ ref }) => ref))], holds: holds(item.key) }
      : { item: item.key, kind, status: 'proposed', note: item.silence, cites: [], holds: holds(item.key) };
  const rules: readonly Rule[] = Object.values(RULES);
  const aliases: readonly Alias[] = Object.values(ALIASES);
  return [
    ...rules.map((rule) => (rule.status === 'proposed' ? { ...entry('rule', rule), proposes: rule.proposes, cites: rule.precedents } : entry('rule', rule))),
    ...Object.values(PRODUCTS).map((product) => entry('product', product)),
    ...aliases.map((alias) => (alias.proposal === undefined ? entry('name', alias) : { ...entry('name', alias), by: alias.proposal.by })),
    ...Object.values(POLICIES).map((policy): KnowledgeEntry => ({
      item: policy.key,
      kind: 'policy',
      status: 'policy',
      note: policy.source,
      cites: [],
      holds: 0,
    })),
  ];
}

const listOf = <Item = string>(cases: readonly Item[]) => ({ count: cases.length, cases });

type Assessed = { readonly row: Row; readonly status: CaseStatus; readonly reasons: readonly HeldReason[]; readonly quality: Quality };

/** Every case read by code under the approvals given, one at a time, so the 300 cases never hold many files open. */
async function assessAll(cases: string, index: readonly Row[], approvals: readonly ApprovalRecord[]) {
  const assessed: Assessed[] = [];
  for (const row of index) {
    const assessment = await assessByCode(join(cases, row.case), { answers: [], travel: [], approvals });
    const status = statusOf(assessment);
    assessed.push({ row, status, reasons: status === 'settled' ? [] : reasonsOf(assessment), quality: await qualityOf(join(cases, row.case)) });
  }
  return assessed;
}

const sameItem = (a: KnowledgeRef, b: KnowledgeRef) => a.id === b.id && a.version === b.version;

/**
 * The operations view's numbers over the S5a cases, each with the case ids it counts (spec 009). Every case is read by
 * code under the approvals given (mappings awaiting approval only), with no model, from the case files alone (invariant 8).
 */
export async function opsPayload(submitted: readonly ApprovalRecord[], { cases }: { readonly cases: string }): Promise<OpsPayload> {
  const index = await readIndex(cases);
  // The basis is the one free text a user submits; it goes to the log and the screen, so no case's identity may be in it.
  for (const row of index) {
    const identity = await readIdentity(join(cases, row.case, 'identity.json'));
    if (submitted.some((approval) => leaks(approval.basis, identity))) throw new InputError('A basis holds an identity value');
  }
  const before = await assessAll(cases, index, []);
  // Only a mapping the cases wait on is approved here; rules and policies stay with the medical lead's review (QUESTIONS.md, "Demo approval").
  const mappings = before.flatMap((one) => one.reasons.flatMap((held) => (held.reason === 'awaiting_approval' && held.kind === 'mapping' ? [held.item] : [])));
  if (!submitted.every((approval) => mappings.some((item) => sameItem(item, approval.item)))) throw new InputError('Only a mapping awaiting approval');
  // Sorted, so the same records in any order give the same payload (invariant 9).
  const approvals = [...submitted].sort((a, b) => (a.item.id < b.item.id ? -1 : 1));
  const assessed = approvals.length === 0 ? before : await assessAll(cases, index, approvals);
  const idsWhere = (keep: (one: Assessed) => boolean) => listOf(assessed.filter(keep).map((one) => one.row.case));
  const byStatus = (keep: (one: Assessed) => boolean) =>
    Object.fromEntries(STATUSES.map((status) => [status, idsWhere((one) => keep(one) && one.status === status)])) as Record<CaseStatus, CaseList>;

  const reasons = new Map<string, HeldReason>();
  for (const { reasons: own } of assessed) for (const reason of own) reasons.set(JSON.stringify(reason), reason);
  const held = [...reasons]
    .map(([key, reason]) => ({ ...reason, ...idsWhere((one) => one.reasons.some((own) => JSON.stringify(own) === key)) }))
    .sort((a, b) => b.count - a.count || (tieOrder(a) < tieOrder(b) ? -1 : 1));
  const totals = byStatus(() => true);
  const visits = index.map((row) => row.visit).sort();
  const minutes = STATUSES.reduce((sum, status) => sum + totals[status].count * MINUTES[status], 0);
  return {
    reader: 'code',
    basisLimit: BASIS_LIMIT,
    waiting: totals.needs_review.count + totals.escalated.count,
    period: { from: visits[0]!, to: visits.at(-1)! },
    clinics: new Set(index.map((row) => row.clinic)).size,
    approvals,
    byClinic: [...new Set(index.map((row) => row.clinic))].sort().map((clinic) => ({ clinic, ...byStatus((one) => one.row.clinic === clinic) })),
    totals,
    held,
    awaiting: held.filter((reason) => reason.reason === 'awaiting_approval').map((reason) => ({ ...reason, ...proposalOf(reason.item) })),
    knowledge: knowledgeList(held),
    recordProblems: PROBLEMS.map((field) => ({ field, ...idsWhere((one) => one.quality[field].length > 0) })),
    time: {
      assumptions: STATUSES.map((status) => ({ status, minutes: MINUTES[status], source: 'assumption' })),
      total: {
        minutes,
        hours: Math.round(minutes / 60),
        terms: STATUSES.map((status) => ({ status, count: totals[status].count, minutes: MINUTES[status] })),
      },
    },
    changes: listOf(
      assessed.flatMap((one, at) => {
        const { status } = before[at]!;
        return status === one.status ? [] : [{ case: one.row.case, clinic: one.row.clinic, before: status, after: one.status }];
      }),
    ),
  };
}

const SINGAPORE = new Intl.DateTimeFormat('en-US', {
  timeZone: 'Asia/Singapore',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  calendar: 'gregory',
  numberingSystem: 'latn',
});

/** An ISO date from a formatter's named parts, since the order a locale shows them in varies (PR A2 review, finding 3). */
export function isoDateOf(parts: readonly Intl.DateTimeFormatPart[]): IsoDate {
  const part = (type: 'year' | 'month' | 'day') => parts.find((one) => one.type === type)!.value;
  const date = `${part('year')}-${part('month')}-${part('day')}`;
  if (!isCalendarDate(date)) throw new Error(`Not a calendar date: ${date}`);
  return date;
}

/** The calendar date in Singapore, where the clinics are, so an approval made before 08:00 isn't dated the day before. */
export const singaporeDate = (now: Date) => isoDateOf(SINGAPORE.formatToParts(now));

/** The longest basis, in characters as the browser counts them; the form's field stops at the same number. */
export const BASIS_LIMIT = 500;

/** A basis over the limit: its own error, so the screen can name the limit rather than say "invalid". */
class BasisTooLong extends InputError {}

/**
 * Boundary check on the body `{ "approvals": [{ item: { id, version }, role, basis }] }`. The server dates each record
 * and marks it simulated (ADR 0011), so a body, record or item that brings its own date, or any other field, is refused.
 */
export function approvalsSubmitted(body: string, today: IsoDate): ApprovalRecord[] {
  let parsed: unknown;
  try {
    parsed = JSON.parse(body);
  } catch {
    throw new InputError('The body is not JSON');
  }
  // Only the fields asked for, at every level: an object with any other key, such as a date of its own, is refused.
  const only = (value: unknown, keys: readonly string[]) =>
    typeof value === 'object' && value !== null && !Array.isArray(value) && Object.keys(value).every((key) => keys.includes(key));
  const shaped = (record: unknown) => only(record, ['item', 'role', 'basis']) && only((record as { item?: unknown }).item, ['id', 'version']);
  if (!only(parsed, ['approvals'])) throw new InputError('The body must be { approvals }');
  const { approvals } = parsed as { approvals?: unknown };
  if (!Array.isArray(approvals) || !approvals.every(shaped)) throw new InputError('approvals must be a list of { item: { id, version }, role, basis }');
  if (approvals.some(({ basis }: { basis: unknown }) => typeof basis === 'string' && basis.length > BASIS_LIMIT))
    throw new BasisTooLong(`A basis is over ${BASIS_LIMIT} characters`);
  try {
    return approvalsFrom(approvals.map((record: object) => ({ ...record, date: today, simulated: true })));
  } catch (error) {
    // approvalsFrom's message names the item and the rule broken; here it is the user's input, so a 400.
    throw new InputError(error instanceof Error ? error.message : 'invalid approval');
  }
}

/**
 * The operations view's API (spec 009): `POST /api/ops` assesses the S5a cases, read by code with no model, under the
 * mapping approvals sent. Every error has a fixed body, as on the case API.
 */
export function opsApi({ cases, runs, clock }: { readonly cases: string; readonly runs: string; readonly clock: () => Date }) {
  return async (request: IncomingMessage, response: ServerResponse) => {
    const send = (status: number, body: object) => {
      response.writeHead(status, { 'content-type': 'application/json' });
      response.end(JSON.stringify(body));
    };
    try {
      if (request.method !== 'POST' || new URL(request.url ?? '/', 'http://127.0.0.1').pathname !== '/api/ops') return send(404, { error: 'not_found' });
      if (!declaresJson(request)) return send(415, { error: 'unsupported_media_type' });
      const approvals = approvalsSubmitted(await bodyOf(request), singaporeDate(clock()));
      const payload = await opsPayload(approvals, { cases });
      // One line per request, written once the basis has passed the leak scan against every case (invariant 11).
      const { settled, needs_review, escalated } = payload.totals;
      const event: LogEvent = { event: 'ops_run', reader: 'code', approvals: payload.approvals, cases: settled.count + needs_review.count + escalated.count };
      appendFileSync(logFile(runs, 'ops'), `${JSON.stringify(event)}\n`);
      send(200, payload);
    } catch (error) {
      if (error instanceof TooLarge) send(413, { error: 'too_large' });
      else if (error instanceof BasisTooLong) send(400, { error: 'basis_too_long' });
      else if (error instanceof InputError) send(400, { error: 'invalid_input' });
      else send(500, { error: 'ops_failed' });
    }
  };
}
