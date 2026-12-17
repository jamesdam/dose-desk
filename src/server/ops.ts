import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { isCalendarDate } from '../data/child.ts';
import { qualityOf } from '../data/quality.ts';
import { ALIASES } from '../knowledge/products.ts';
import { assessByCode } from '../run.ts';
import type { ApprovalRecord, Assessment, CaseList, CaseStatus, HeldReason, IsoDate, OpsPayload, Quality } from '../types.ts';

const STATUSES: readonly CaseStatus[] = ['settled', 'needs_review', 'escalated'];

/** Illustrative minutes per case, not measured (QUESTIONS.md, spec 009): week 1 discovery times real cases to replace them. */
const MINUTES: Readonly<Record<CaseStatus, number>> = { settled: 5, needs_review: 20, escalated: 30 };

const PROBLEMS = ['possibleDuplicates', 'possibleConflicts', 'missingLot', 'unknownProducts', 'twoReadings', 'unreadDates', 'leads'] as const;

type Row = { readonly case: string; readonly clinic: string; readonly visit: IsoDate };

/** Boundary check on `index.json`, the S5a case list: a missing or malformed row fails loudly. */
async function readIndex(cases: string): Promise<Row[]> {
  const rows: unknown = JSON.parse(await readFile(join(cases, 'index.json'), 'utf8'));
  const valid = (row: unknown) => {
    const { case: id, clinic, visit } = (row ?? {}) as Record<string, unknown>;
    return typeof id === 'string' && typeof clinic === 'string' && isCalendarDate(visit);
  };
  if (!Array.isArray(rows) || rows.length === 0 || !rows.every(valid))
    throw new Error(`${join(cases, 'index.json')} must list at least one { case, clinic, visit }, each visit a real YYYY-MM-DD date`);
  return rows as Row[];
}

/** A case is settled only with nothing to review and no possible same dose for a person to confirm (invariant 5). */
function statusOf(assessment: Assessment): CaseStatus {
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

const listOf = (cases: readonly string[]): CaseList => ({ count: cases.length, cases });

/**
 * The operations view's numbers over the S5a cases, each with the case ids it counts (spec 009). Every case is read by
 * code under the approvals given, with no model, from the case files alone (invariant 8).
 */
export async function opsPayload(approvals: readonly ApprovalRecord[], { cases }: { readonly cases: string }): Promise<OpsPayload> {
  const index = await readIndex(cases);
  const assessed: { row: Row; status: CaseStatus; reasons: HeldReason[]; quality: Quality }[] = [];
  // One case at a time, so the 300 cases never hold many files open.
  for (const row of index) {
    const assessment = await assessByCode(join(cases, row.case), { answers: [], travel: [], approvals });
    const status = statusOf(assessment);
    assessed.push({ row, status, reasons: status === 'settled' ? [] : reasonsOf(assessment), quality: await qualityOf(join(cases, row.case)) });
  }
  const idsWhere = (keep: (one: (typeof assessed)[number]) => boolean) => listOf(assessed.filter(keep).map((one) => one.row.case));
  const byStatus = (keep: (one: (typeof assessed)[number]) => boolean) =>
    Object.fromEntries(STATUSES.map((status) => [status, idsWhere((one) => keep(one) && one.status === status)])) as Record<CaseStatus, CaseList>;

  const reasons = new Map<string, HeldReason>();
  for (const { reasons: own } of assessed) for (const reason of own) reasons.set(JSON.stringify(reason), reason);
  const held = [...reasons]
    .map(([key, reason]) => ({ ...reason, ...idsWhere((one) => one.reasons.some((own) => JSON.stringify(own) === key)) }))
    .sort((a, b) => b.count - a.count || (tieOrder(a) < tieOrder(b) ? -1 : 1));
  const totals = byStatus(() => true);
  const visits = index.map((row) => row.visit).sort();
  return {
    reader: 'code',
    period: { from: visits[0]!, to: visits.at(-1)! },
    clinics: new Set(index.map((row) => row.clinic)).size,
    approvals,
    byClinic: [...new Set(index.map((row) => row.clinic))].sort().map((clinic) => ({ clinic, ...byStatus((one) => one.row.clinic === clinic) })),
    totals,
    held,
    awaiting: held.filter((reason) => reason.reason === 'awaiting_approval'),
    recordProblems: PROBLEMS.map((field) => ({ field, ...idsWhere((one) => one.quality[field].length > 0) })),
    time: {
      assumptions: STATUSES.map((status) => ({ status, minutes: MINUTES[status], source: 'assumption' })),
      total: {
        minutes: STATUSES.reduce((sum, status) => sum + totals[status].count * MINUTES[status], 0),
        terms: STATUSES.map((status) => ({ status, count: totals[status].count, minutes: MINUTES[status] })),
      },
    },
  };
}
