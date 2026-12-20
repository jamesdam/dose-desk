import { cp, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, expect, test } from 'vitest';
import { leaks } from '../../src/agent/mask.ts';
import { assessByCode } from '../../src/run.ts';
import { caseApi, dueRelations } from '../../src/server/api.ts';
import type { IsoDate, Plan } from '../../src/types.ts';
import { assessCase, caseCopy } from '../cli.ts';
import { serve } from './serve.ts';

/** The demo root as it is, and a generated root holding one copy of gen-001, so a test can change it. */
async function generatedCopy() {
  const generated = await mkdtemp(join(tmpdir(), 'generated-'));
  await cp('data/generated/gen-001', join(generated, 'gen-001'), { recursive: true });
  return { cases: 'data/cases', generated };
}

let close = async () => {};
afterEach(() => close());

/** Starts the API over a cases directory, logging to a fresh directory, and posts to it. */
async function api(cases = 'data/cases', generated = 'data/generated') {
  const runs = await mkdtemp(join(tmpdir(), 'runs-'));
  const server = await serve(caseApi({ cases, generated, runs }));
  close = server.close;
  const post = (path: string, body: string, type = 'application/json') =>
    fetch(`${server.base}${path}`, { method: 'POST', headers: { 'content-type': type }, body });
  const assess = (caseId: string, answers: unknown = []) => post(`/api/cases/${caseId}/assess`, JSON.stringify({ answers }));
  return { runs, post, assess };
}

const generatedIdentity = async (caseId: string, root = 'data/generated') =>
  JSON.parse(await readFile(join(root, caseId, 'identity.json'), 'utf8')) as { name: string; id: string };

const identityOf = async (caseId: string) => JSON.parse(await readFile(`data/cases/${caseId}/identity.json`, 'utf8')) as { name: string; id: string };

// Spec 006 check 2: the assessment is the CLI's, for the same inputs; the sources are the masked lines; the knowledge is
// each item the assessment names. Check 3: nothing served holds the case's identity.
test.each(['hard-01', 'routine-01', 'lead-01'])('%s is served as the CLI assesses it, masked, with the knowledge it names', async (caseId) => {
  const { assess } = await api();
  const response = await assess(caseId);
  expect(response.status).toBe(200);
  expect(response.headers.get('content-type')).toBe('application/json');
  const payload = (await response.json()) as { sources: { S1: { id: string; text: string }[] }; assessment: unknown; knowledge: unknown[] };
  expect(`${JSON.stringify(payload.assessment, null, 2)}\n`).toBe(assessCase(caseId).stdout);
  expect(payload.sources.S1[0]?.text).toContain('[REDACTED]');
  expect(leaks(payload, await identityOf(caseId))).toBe(false);
});

test('hard-01 names R2 v1 with its status, citations and approval, and the sources include no S2 when there is no parent.txt', async () => {
  const { assess } = await api();
  const payload = (await (await assess('hard-01')).json()) as { sources: object; knowledge: Record<string, unknown>[] };
  expect(payload.sources).not.toHaveProperty('S2');
  const r2 = payload.knowledge.find((item) => (item.key as { id: string }).id === 'R2');
  expect(r2).toMatchObject({ key: { id: 'R2', version: 1 }, status: 'approved', sources: expect.any(Array), approval: { simulated: true } });
});

test('lead-01 serves its recollection as S2', async () => {
  const { assess } = await api();
  const payload = (await (await assess('lead-01')).json()) as { sources: { S2: { id: string }[] } };
  expect(payload.sources.S2.map((line) => line.id)).toEqual(['S2-L1', 'S2-L2']);
});

test('an answer reruns the case as the CLI does, and each request writes one run log', async () => {
  const { assess, runs } = await api();
  const response = await assess('hard-01', ['S1-L4=2025-04-03']);
  const { assessment } = (await response.json()) as { assessment: unknown };
  expect(`${JSON.stringify(assessment, null, 2)}\n`).toBe(assessCase('hard-01', 'data/cases', ['--answer', 'S1-L4=2025-04-03']).stdout);
  expect(await readdir(runs)).toHaveLength(1);
  await assess('hard-01');
  expect(await readdir(runs)).toHaveLength(2);
});

const fixed = async (response: Response) => ({ status: response.status, type: response.headers.get('content-type'), body: await response.text() });

test.each([
  ['an unknown case', '/api/cases/nobody-01/assess'],
  ['an encoded path out of the cases directory', '/api/cases/..%2Fcases%2Fhard-01/assess'],
  ['an encoded parent directory', '/api/cases/%2E%2E/assess'],
  ['another route', '/api/cases/hard-01/run'],
])('%s is 404 with a fixed body', async (_kind, path) => {
  const { post } = await api();
  expect(await fixed(await post(path, '{"answers":[]}'))).toEqual({ status: 404, type: 'application/json', body: '{"error":"not_found"}' });
});

test('a body that is not declared as JSON is 415, so a cross-origin form post needs a preflight', async () => {
  const { post } = await api();
  expect(await fixed(await post('/api/cases/hard-01/assess', '{"answers":[]}', 'text/plain'))).toEqual({
    status: 415,
    type: 'application/json',
    body: '{"error":"unsupported_media_type"}',
  });
});

test.each([
  ['a body that is not JSON', 'answers'],
  ['answers that are not a list of strings', '{"answers":[4]}'],
  ['no answers field', '{}'],
  ['an answer the boundary rejects', '{"answers":["S1-L4=4 March"]}'],
  ['an answer naming no entry', '{"answers":["S1-L1=2025-01-01"]}'],
  ['a line answered twice', '{"answers":["S1-L4=2025-04-03","S1-L4=2025-04-03"]}'],
  ['a date that is not a reading of the line', '{"answers":["S1-L4=2025-01-01"]}'],
])('%s is 400 with a fixed body', async (_kind, body) => {
  const { post } = await api();
  expect(await fixed(await post('/api/cases/hard-01/assess', body))).toEqual({ status: 400, type: 'application/json', body: '{"error":"invalid_input"}' });
});

test('a replay miss is 500 with a fixed body and no error text', async () => {
  const copy = await caseCopy('hard-01');
  await rm(copy.recordingPath);
  const { assess } = await api(copy.casesDir);
  expect(await fixed(await assess('hard-01'))).toEqual({ status: 500, type: 'application/json', body: '{"error":"assessment_failed"}' });
});

// Check 3: masking removes exact values only, so a name written in another case survives it; the served evidence is
// scanned again and withheld on a hit, and the case escalates before any model call.
test('a booklet with a case-variant name is served with its evidence withheld', async () => {
  const copy = await caseCopy('hard-01');
  await copy.editBooklet((text) => text.replace('Leo Marchetti', 'LEO MARCHETTI'));
  const { assess } = await api(copy.casesDir);
  const response = await assess('hard-01');
  expect(response.status).toBe(200);
  const payload = (await response.json()) as object;
  expect(payload).toMatchObject({ sources: { withheld: true }, assessment: { kind: 'escalated', reason: 'identity_leak' } });
  expect(leaks(payload, await identityOf('hard-01'))).toBe(false);
});

// Review note (A-F3): the body is read with a bound, so a large post can't fill the process's memory.
test('a body over 64 KiB is 413 with a fixed body', async () => {
  const { post } = await api();
  const body = JSON.stringify({ answers: [], padding: 'x'.repeat(65 * 1024) });
  expect(await fixed(await post('/api/cases/hard-01/assess', body))).toEqual({ status: 413, type: 'application/json', body: '{"error":"too_large"}' });
});

// Spec 013 checks 15 and 16: the payload carries the case's validated dates, and each due row's earliest date worded
// against the visit, so the screen compares nothing.
test("the payload holds the child dates and each due row's relation to the visit", async () => {
  const { assess } = await api();
  const payload = (await (await assess('hard-01', ['S1-L4=2025-03-04'])).json()) as { child: unknown; dueRelations: unknown };
  expect(payload.child).toEqual({ dob: '2023-06-15', visit: '2026-11-18' });
  expect(payload.dueRelations).toEqual(
    ['measles', 'mumps', 'rubella', 'varicella'].map((antigen) => ({ antigen, relation: 'Can be given at this visit (due since this date)' })),
  );
});

// A booklet's dates can't pass the visit, so the equal and later cases are checked on plan rows directly.
const due = (antigen: Plan['antigen'], earliest: IsoDate): Plan => ({
  antigen,
  status: 'due',
  dose: 2,
  earliest,
  vaccines: ['MMR'],
  flags: [],
  because: { rules: [], lines: [], child: [], dimensions: [] },
});

test('a due row dated before, on or after the visit reads so', () => {
  const rows = [
    due('measles', '2025-03-19'),
    due('mumps', '2025-03-20'),
    due('rubella', '2025-03-21'),
    { ...due('varicella', '2025-03-20'), status: 'complete' } as Plan,
  ];
  expect(dueRelations(rows, '2025-03-20')).toEqual([
    { antigen: 'measles', relation: 'Can be given at this visit (due since this date)' },
    { antigen: 'mumps', relation: 'Can be given at this visit (due from this date)' },
    { antigen: 'rubella', relation: 'Not yet due at this visit' },
  ]);
});

// Spec 013 check 4 (critical, the response boundary): a case id from the generated root is assessed by code, as the
// operations view reads it, from its case files only (invariant 8), with no recording and no model.
test('a generated case is served as the operations view reads it, masked, labelled as read by code, with the child dates', async () => {
  const { assess, runs } = await api();
  const response = await assess('gen-001');
  expect(response.status).toBe(200);
  const payload = (await response.json()) as { reader: string; assessment: unknown; sources: { S1: { text: string }[] }; child: unknown };
  expect(payload.reader).toBe('code');
  expect(payload.assessment).toEqual(await assessByCode('data/generated/gen-001', { answers: [], travel: [], approvals: [] }));
  expect(payload.sources.S1[0]?.text).toContain('[REDACTED]');
  expect(payload.child).toEqual(JSON.parse(await readFile('data/generated/gen-001/child.json', 'utf8')));
  expect(leaks(payload, await generatedIdentity('gen-001'))).toBe(false);
  // Invariant 11: the run is logged, once.
  expect(await readdir(runs)).toHaveLength(1);
});

test('a demo case is still replayed, and is labelled so', async () => {
  const { assess } = await api();
  expect(((await (await assess('hard-01')).json()) as { reader: string }).reader).toBe('replay');
});

test('a generated case has no recording, and needs none', async () => {
  const copy = await generatedCopy();
  expect(await readdir(join(copy.generated, 'gen-001'))).not.toContain('recordings');
  const { assess } = await api(copy.cases, copy.generated);
  expect((await assess('gen-001')).status).toBe(200);
});

// Masking removes exact values only, so a case-variant name written in the booklet survives it: the evidence is withheld
// and the case escalates, as for a demo case.
test('a generated case whose identity survives masking is served withheld and escalated, with no identity in it', async () => {
  const copy = await generatedCopy();
  const identity = await generatedIdentity('gen-001', copy.generated);
  await writeFile(
    join(copy.generated, 'gen-001', 'booklet.txt'),
    `${await readFile(join(copy.generated, 'gen-001', 'booklet.txt'), 'utf8')}${identity.name.toUpperCase()}\n`,
  );
  const { assess } = await api(copy.cases, copy.generated);
  const response = await assess('gen-001');
  expect(response.status).toBe(200);
  const payload = (await response.json()) as { sources: unknown; assessment: { kind: string; reason: string } };
  expect(payload.sources).toEqual({ withheld: true });
  expect(payload.assessment).toMatchObject({ kind: 'escalated', reason: 'identity_leak' });
  expect(leaks(payload, identity)).toBe(false);
});

test("a generated case takes the nurse's answers as the CLI does, and a bad one is the fixed 400", async () => {
  const { assess, post } = await api();
  expect((await assess('gen-001', [])).status).toBe(200);
  expect(await fixed(await post('/api/cases/gen-001/assess', '{"answers":["S1-L1=4 March"]}'))).toEqual({
    status: 400,
    type: 'application/json',
    body: '{"error":"invalid_input"}',
  });
});

// The roots are fixed: an id is matched as sent against the two directory listings, so nothing else can be read.
test.each([
  ['an id in neither root', '/api/cases/gen-9999/assess'],
  ['an encoded path from the generated root to the demo root', '/api/cases/..%2Fcases%2Fhard-01/assess'],
  ['an encoded path out of the generated root', '/api/cases/..%2F..%2Fsrc%2Frun.ts/assess'],
  ['an encoded parent directory', '/api/cases/%2E%2E/assess'],
  ['the generated index file', '/api/cases/index.json/assess'],
])('%s is 404 with a fixed body', async (_kind, path) => {
  const { post } = await api();
  expect(await fixed(await post(path, '{"answers":[]}'))).toEqual({ status: 404, type: 'application/json', body: '{"error":"not_found"}' });
});

test('a case in both roots is the demo case', async () => {
  const copy = await generatedCopy();
  await cp('data/cases/hard-01', join(copy.generated, 'hard-01'), { recursive: true });
  const { assess } = await api(copy.cases, copy.generated);
  expect(((await (await assess('hard-01')).json()) as { reader: string }).reader).toBe('replay');
});
