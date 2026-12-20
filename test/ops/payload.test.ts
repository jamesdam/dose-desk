import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeAll, expect, test } from 'vitest';
import { qualityOf } from '../../src/data/quality.ts';
import { opsPayload } from '../../src/server/ops.ts';
import type { CaseList, OpsPayload, Quality } from '../../src/types.ts';
import { generatedIds } from '../generated.ts';

// Spec 009 checks 2 and 3: every number in the operations payload traces to case rows.
const CASES = 'data/generated';
let ops: OpsPayload;
let quality: Quality[];
let index: { case: string; clinic: string }[];
beforeAll(async () => {
  ops = await opsPayload([], { cases: CASES });
  quality = [];
  for (const id of await generatedIds()) quality.push(await qualityOf(join(CASES, id)));
  index = JSON.parse(await readFile(join(CASES, 'index.json'), 'utf8')) as typeof index;
}, 60_000);

/** Every case list in the payload, wherever it sits. */
function listsIn(value: unknown): CaseList[] {
  if (Array.isArray(value)) return value.flatMap(listsIn);
  if (typeof value !== 'object' || value === null) return [];
  const own = 'cases' in value && 'count' in value ? [value as CaseList] : [];
  return [...own, ...Object.values(value).flatMap(listsIn)];
}
const sorted = (ids: Iterable<string>) => [...ids].sort();

test('the payload names its reader, period and clinics, and every count is its list', () => {
  expect(ops).toMatchObject({ reader: 'code', period: { from: '2026-11-01', to: '2026-11-30' }, clinics: 20, approvals: [] });
  const lists = listsIn(ops);
  expect(lists.length).toBeGreaterThan(60);
  for (const list of lists) expect(list.count).toBe(list.cases.length);
});

test('the clinic lists partition the cases in index.json, and the totals are 125 settled, 175 held for review, 0 escalated', () => {
  expect(ops.byClinic.map((row) => row.clinic)).toEqual(sorted(new Set(index.map((row) => row.clinic))));
  const perClinic = ops.byClinic.flatMap((row) => [...row.settled.cases, ...row.needs_review.cases, ...row.escalated.cases]);
  expect(sorted(perClinic)).toEqual(sorted(index.map((row) => row.case)));
  for (const row of ops.byClinic)
    for (const id of [...row.settled.cases, ...row.needs_review.cases, ...row.escalated.cases])
      expect(index.find((entry) => entry.case === id)!.clinic).toBe(row.clinic);
  expect([ops.totals.settled.count, ops.totals.needs_review.count, ops.totals.escalated.count]).toEqual([125, 175, 0]);
  for (const status of ['settled', 'needs_review', 'escalated'] as const)
    expect(sorted(ops.totals[status].cases)).toEqual(sorted(ops.byClinic.flatMap((row) => row[status].cases)));
});

test('every held case has a reason from its assessment, and no settled case has one', () => {
  const held = new Set([...ops.totals.needs_review.cases, ...ops.totals.escalated.cases]);
  expect(sorted(new Set(ops.held.flatMap((reason) => reason.cases)))).toEqual(sorted(held));
  expect(ops.held.map(({ cases, ...reason }) => ({ ...reason, count: cases.length }))).toEqual([
    { reason: 'possible_same_dose', count: 60 },
    { reason: 'awaiting_approval', item: { id: 'P4', version: 1 }, kind: 'rule', count: 34 },
    { reason: 'awaiting_approval', item: { id: 'alias:MMR-II', version: 1 }, kind: 'mapping', count: 30 },
    { reason: 'awaiting_approval', item: { id: 'alias:Varivaks', version: 1 }, kind: 'mapping', count: 18 },
    { reason: 'awaiting_approval', item: { id: 'P1', version: 1 }, kind: 'rule', count: 14 },
    { reason: 'awaiting_approval', item: { id: 'P3', version: 1 }, kind: 'rule', count: 13 },
    { reason: 'awaiting_approval', item: { id: 'alias:Prioriks', version: 1 }, kind: 'mapping', count: 12 },
    { reason: 'date_question', count: 10 },
  ]);
});

// Spec 017: the model's proposed names (Varivaks, Prioriks) wait for approval as MMR-II does.
test('each mapping awaiting approval holds exactly the cases whose quality report names it, and rules come from assessments', () => {
  for (const mapping of ops.awaiting.filter((item) => item.kind === 'mapping')) {
    const named = quality.filter((record) => record.unknownProducts.some((product) => product.awaitingApproval?.id === mapping.item.id));
    expect(sorted(mapping.cases), mapping.item.id).toEqual(sorted(named.map((record) => record.case)));
  }
  expect(ops.awaiting.map(({ item, kind, count }) => ({ id: item.id, kind, count }))).toEqual([
    { id: 'P4', kind: 'rule', count: 34 },
    { id: 'alias:MMR-II', kind: 'mapping', count: 30 },
    { id: 'alias:Varivaks', kind: 'mapping', count: 18 },
    { id: 'P1', kind: 'rule', count: 14 },
    { id: 'P3', kind: 'rule', count: 13 },
    { id: 'alias:Prioriks', kind: 'mapping', count: 12 },
  ]);
});

test('each record problem lists exactly the cases whose quality report has it', () => {
  const fields = ['possibleDuplicates', 'possibleConflicts', 'missingLot', 'unknownProducts', 'twoReadings', 'unreadDates', 'leads'] as const;
  expect(ops.recordProblems.map((problem) => problem.field)).toEqual(fields);
  for (const problem of ops.recordProblems)
    expect(sorted(problem.cases), problem.field).toEqual(sorted(quality.filter((record) => record[problem.field].length > 0).map((record) => record.case)));
});

test("the time total is each status's count times its assumed minutes", () => {
  expect(ops.time.assumptions).toEqual([
    { status: 'settled', minutes: 5, source: 'assumption' },
    { status: 'needs_review', minutes: 20, source: 'assumption' },
    { status: 'escalated', minutes: 30, source: 'assumption' },
  ]);
  expect(ops.time.total.terms).toEqual([
    { status: 'settled', count: 125, minutes: 5 },
    { status: 'needs_review', count: 175, minutes: 20 },
    { status: 'escalated', count: 0, minutes: 30 },
  ]);
  expect(ops.time.total.minutes).toBe(125 * 5 + 175 * 20 + 0 * 30);
});

// The total in hours, rounded to the nearest hour, so the view shows an estimate a reader can take in and computes nothing.
test('the time total is also served in whole hours', () => {
  expect(ops.time.total.hours).toBe(Math.round(4125 / 60));
});

// Code review of spec 009 PR A1, finding 3: index.json is checked at the boundary, so a bad visit or an empty list fails
// loudly instead of becoming the view's period.
test('an index with a visit that is no calendar date, or with no cases, is refused', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'ops-index-'));
  try {
    for (const rows of [[{ case: 'gen-001', clinic: 'C07', visit: '1/11/2026' }], [{ case: 'gen-001', clinic: 'C07', visit: '2026-02-30' }], []]) {
      await writeFile(join(dir, 'index.json'), JSON.stringify(rows));
      await expect(opsPayload([], { cases: dir }), JSON.stringify(rows)).rejects.toThrow('index.json');
    }
  } finally {
    await rm(dir, { recursive: true });
  }
});

// Spec 013 check 11: the total of cases waiting for a person is the server's, so the screen counts nothing.
test('the waiting total is the cases that need review plus those escalated', () => {
  expect(ops.waiting).toBe(ops.totals.needs_review.count + ops.totals.escalated.count);
  expect(ops.waiting).toBe(175);
});

// Spec 017 check 4: a name the model proposed shows who proposed it, what it reads as, its reason and the lines it read.
test('a mapping the model proposed carries its product, reason and evidence; a curated one carries none', async () => {
  const proposals = JSON.parse(await readFile('src/knowledge/model-proposals.json', 'utf8')) as { text: string; reason: string; evidence: unknown[] }[];
  const prioriks = proposals.find((proposal) => proposal.text === 'Prioriks')!;
  const awaiting = ops.awaiting.find((item) => item.item.id === 'alias:Prioriks')!;
  expect(awaiting.proposal).toEqual({
    by: 'model',
    product: 'Priorix',
    antigens: ['measles', 'mumps', 'rubella'],
    reason: prioriks.reason,
    evidence: prioriks.evidence,
    lines: prioriks.evidence.length,
  });
  expect(ops.awaiting.find((item) => item.item.id === 'alias:MMR-II')!.proposal).toBeUndefined();
});

// Spec 018 check 1: every knowledge item once, with what it rests on and the cases it holds while proposed.
test('the knowledge list holds every rule, product, name and policy once, and what each proposed item holds', () => {
  const ids = ops.knowledge.map(({ item }) => item.id);
  expect(new Set(ids).size).toBe(ids.length);
  expect(['rule', 'product', 'name', 'policy'].map((kind) => ops.knowledge.filter((one) => one.kind === kind).length)).toEqual([12, 3, 6, 3]);
  for (const entry of ops.knowledge) {
    const held = ops.awaiting.find(({ item }) => item.id === entry.item.id);
    expect(entry.holds, entry.item.id).toBe(held?.count ?? 0);
    if (entry.status !== 'proposed') expect(entry.holds, entry.item.id).toBe(0);
  }
  expect(ops.knowledge.find(({ item }) => item.id === 'R3')).toMatchObject({ item: { id: 'R3', version: 2 }, kind: 'rule', status: 'approved', cites: ['Q6'] });
  expect(ops.knowledge.find(({ item }) => item.id === 'P4')).toMatchObject({
    item: { id: 'P4', version: 1 },
    status: 'proposed',
    note: expect.stringContaining('NCIS silent') as string,
    proposes: expect.stringContaining('28 days') as string,
    cites: ['F4'],
    holds: 34,
  });
  expect(ops.knowledge.find(({ item }) => item.id === 'alias:Prioriks')).toMatchObject({ kind: 'name', status: 'proposed', by: 'model', holds: 12 });
  expect(ops.knowledge.find(({ item }) => item.id === 'alias:MMR-II')).not.toHaveProperty('by');
  expect(ops.knowledge.find(({ item }) => item.id === 'conflicting-date')).toMatchObject({ kind: 'policy', status: 'policy', holds: 0 });
});
