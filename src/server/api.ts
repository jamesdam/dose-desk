import { isUtf8 } from 'node:buffer';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { settingsFrom } from '../agent/model.ts';
import { readChild } from '../data/child.ts';
import { answerFrom, InputError, type Inputs } from '../decide/inputs.ts';
import { POLICIES, type Policy } from '../knowledge/policies.ts';
import { ALIASES, PRODUCTS } from '../knowledge/products.ts';
import { RULES } from '../knowledge/rules.ts';
import { inCase, readIdentity, runByCode, runCase, sourcesOf, type Agent } from '../run.ts';
import type { Answer, Assessment, CasePayload, CitedItem, IsoDate, KnowledgeItem, KnowledgeRef, Plan, Sources, VisitRelation } from '../types.ts';

const ITEMS: readonly (KnowledgeItem | Policy)[] = [RULES, PRODUCTS, ALIASES, POLICIES].flatMap((table) => Object.values(table));

/** Every `{ id, version }` an assessment names, wherever it sits in the trace. */
function refsIn(value: unknown): KnowledgeRef[] {
  if (Array.isArray(value)) return value.flatMap(refsIn);
  if (typeof value !== 'object' || value === null) return [];
  const { id, version } = value as Record<string, unknown>;
  const own = typeof id === 'string' && typeof version === 'number' ? [{ id, version }] : [];
  return [...own, ...Object.values(value).flatMap(refsIn)];
}

/** What a screen may cite of an item: its status with its citations and approval, or with the silence it was proposed on. */
function cited(item: KnowledgeItem | Policy): CitedItem {
  if (!('status' in item)) return { key: item.key, source: item.source };
  return item.status === 'approved'
    ? { key: item.key, status: item.status, sources: item.sources, approval: item.approval }
    : { key: item.key, status: item.status, silence: item.silence };
}

const knowledgeIn = (assessment: Assessment) =>
  ITEMS.filter(({ key }) => refsIn(assessment).some((ref) => ref.id === key.id && ref.version === key.version)).map(cited);

/** Boundary check on the request body: `{ "answers": ["S1-L<n>=<reading>", ...] }`. */
function answersIn(body: string): Answer[] {
  let parsed: unknown;
  try {
    parsed = JSON.parse(body);
  } catch {
    throw new InputError('The body is not JSON');
  }
  const { answers } = (parsed ?? {}) as Record<string, unknown>;
  if (!Array.isArray(answers) || !answers.every((answer) => typeof answer === 'string')) throw new InputError('answers must be a list of strings');
  return answers.map(answerFrom);
}

/** A body of answers is a few hundred bytes; a larger one is refused without being kept. */
const MAX_BODY = 64 * 1024;

/** A JSON body can't come from a plain cross-origin form, and a script must ask first, which the dev server refuses. */
export const declaresJson = (request: IncomingMessage) => request.headers['content-type']?.split(';')[0]?.trim() === 'application/json';

export class TooLarge extends Error {}

/** The body's bytes, decoded once as strict UTF-8, so a character split across chunks is read whole (PR A2 review, finding 1). */
export async function bodyOf(request: IncomingMessage) {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of request as AsyncIterable<Buffer>) {
    size += chunk.length;
    if (size <= MAX_BODY) chunks.push(chunk);
  }
  if (size > MAX_BODY) throw new TooLarge();
  const bytes = Buffer.concat(chunks);
  if (!isUtf8(bytes)) throw new InputError('The body is not UTF-8');
  return bytes.toString('utf8');
}

/** Each due plan row's earliest date against the visit; the screen shows the words and compares no dates. */
export function dueRelations(rows: readonly Plan[], visit: IsoDate): CasePayload['dueRelations'] {
  return rows.flatMap((plan) => {
    if (plan.status !== 'due') return [];
    const relation: VisitRelation =
      plan.earliest < visit
        ? 'Can be given at this visit (due since this date)'
        : plan.earliest === visit
          ? 'Can be given at this visit (due from this date)'
          : 'Not yet due at this visit';
    return [{ antigen: plan.antigen, relation }];
  });
}

/** What the screen shows of a case already assessed: its masked lines unless an identity value survived masking (ADR 0007), the knowledge, and the child's validated dates. */
async function payloadOf(caseDir: string, assessment: Assessment, approvals: Inputs['approvals'], reader: CasePayload['reader']): Promise<CasePayload> {
  const identity = await readIdentity(join(caseDir, 'identity.json'));
  const { maskedLines, recollection, leaked } = await sourcesOf(caseDir, await readFile(join(caseDir, 'booklet.txt'), 'utf8'), identity);
  const sources: Sources = leaked ? { withheld: true } : { S1: maskedLines, ...(recollection.masked.length > 0 && { S2: recollection.masked }) };
  const child = await readChild(join(caseDir, 'child.json'));
  return {
    reader,
    sources,
    assessment,
    knowledge: knowledgeIn(assessment),
    approvals,
    child,
    dueRelations: assessment.kind === 'assessed' ? dueRelations(assessment.plan, child.visit) : [],
  };
}

/**
 * A demo case assessed in replay under the answers and approval records given, with its masked lines unless an identity
 * value survived masking (ADR 0007), and the records, so an approval chip shows the sign-off the engine relied on.
 */
export async function casePayload(caseDir: string, { answers, approvals }: Pick<Inputs, 'answers' | 'approvals'>, agent: Agent): Promise<CasePayload> {
  return payloadOf(caseDir, await runCase(caseDir, { answers, travel: [], approvals }, agent), approvals, 'replay');
}

/**
 * A generated case assessed by code, as the operations view reads it: from its case files only, with no model and no
 * recording (spec 009, decision 1a), and under no approvals: the simulated ones live on the operations page.
 */
export async function generatedCasePayload(caseDir: string, { answers }: Pick<Inputs, 'answers'>, runs: string): Promise<CasePayload> {
  const inputs = { answers, travel: [], approvals: [] };
  return payloadOf(caseDir, await runByCode(caseDir, inputs, runs), inputs.approvals, 'code');
}

const directoriesIn = async (root: string) => (await readdir(root, { withFileTypes: true })).filter((entry) => entry.isDirectory()).map((entry) => entry.name);

/**
 * The case screen's API (spec 006, decision 2a): `POST /api/cases/:id/assess` reruns a demo case in replay, with no model
 * call, or a generated case by code (spec 013), under the answers given. A case id is matched as sent against the
 * directories of the two fixed roots, the demo root first, so nothing else can be read. It serves the assessment, the case's masked lines unless an identity value survived
 * masking (ADR 0007), and the knowledge items the assessment names. Every error has a fixed body: its text could quote
 * a file.
 */
export function caseApi({ cases, generated, runs }: { readonly cases: string; readonly generated: string; readonly runs: string }) {
  const agent = { settings: settingsFrom({}), runs, recordingsOf: inCase };
  return async (request: IncomingMessage, response: ServerResponse) => {
    const send = (status: number, body: object) => {
      response.writeHead(status, { 'content-type': 'application/json' });
      response.end(JSON.stringify(body));
    };
    try {
      // The id is matched as sent, never decoded, against the case directories, so no path can leave them.
      const [, caseId] = /^\/api\/cases\/([^/]+)\/assess$/.exec(new URL(request.url ?? '/', 'http://127.0.0.1').pathname) ?? [];
      const isDemo = caseId !== undefined && (await directoriesIn(cases)).includes(caseId);
      const isGenerated = caseId !== undefined && !isDemo && (await directoriesIn(generated)).includes(caseId);
      if (request.method !== 'POST' || caseId === undefined || !(isDemo || isGenerated)) return send(404, { error: 'not_found' });
      if (!declaresJson(request)) return send(415, { error: 'unsupported_media_type' });
      const answers = answersIn(await bodyOf(request));
      send(
        200,
        isDemo
          ? await casePayload(join(cases, caseId), { answers, approvals: [] }, agent)
          : await generatedCasePayload(join(generated, caseId), { answers }, runs),
      );
    } catch (error) {
      if (error instanceof TooLarge) send(413, { error: 'too_large' });
      else if (error instanceof InputError) send(400, { error: 'invalid_input' });
      else send(500, { error: 'assessment_failed' });
    }
  };
}
