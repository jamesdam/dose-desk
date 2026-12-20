import { mkdtemp, readdir, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, expect, test } from 'vitest';
import { opsApi } from '../../src/server/ops.ts';
import { assessByCode } from '../../src/run.ts';
import type { OpsPayload } from '../../src/types.ts';
import { generatedIds } from '../generated.ts';
import { serve } from '../server/serve.ts';

let close = async () => {};
afterEach(() => close());

const CLOCK = () => new Date('2026-12-18T02:00:00Z');
const MMR_II = { item: { id: 'alias:MMR-II', version: 1 }, role: 'medical lead', basis: 'Same product as M-M-R II; synthetic sign-off' };
const RECORD = { ...MMR_II, date: '2026-12-18', simulated: true };

async function api() {
  const runs = await mkdtemp(join(tmpdir(), 'runs-'));
  const server = await serve(opsApi({ cases: 'data/generated', runs, clock: CLOCK }));
  close = server.close;
  const ops = async (approvals: unknown[]) => {
    const response = await fetch(`${server.base}/api/ops`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ approvals }),
    });
    expect(response.status).toBe(200);
    return { text: await response.text() };
  };
  return { runs, ops };
}
const payloadOf = ({ text }: { text: string }) => JSON.parse(text) as OpsPayload;

// Spec 009 check 5, ADR 0011's rerun tests: approving the mapping moves exactly the cases that waited on it.
test('approving alias:MMR-II settles exactly the 30 cases that waited on it, and every held case keeps a reason', async () => {
  const { ops } = await api();
  const before = payloadOf(await ops([]));
  expect(before.changes).toEqual({ count: 0, cases: [] });
  const after = payloadOf(await ops([MMR_II]));
  expect([after.totals.settled.count, after.totals.needs_review.count, after.totals.escalated.count]).toEqual([155, 145, 0]);
  expect(after.changes.count).toBe(30);
  const waited = before.awaiting.find((item) => item.item.id === 'alias:MMR-II')!.cases;
  expect(after.changes.cases.map((change) => change.case)).toEqual(waited);
  const index = JSON.parse(await readFile('data/generated/index.json', 'utf8')) as { case: string; clinic: string }[];
  for (const change of after.changes.cases)
    expect(change).toEqual({ case: change.case, clinic: index.find((row) => row.case === change.case)!.clinic, before: 'needs_review', after: 'settled' });
  // Only the model's proposed names (spec 017) still wait.
  expect(after.awaiting.filter((item) => item.kind === 'mapping').map((item) => item.item.id)).toEqual(['alias:Varivaks', 'alias:Prioriks']);
  const held = [...after.totals.needs_review.cases, ...after.totals.escalated.cases].sort();
  expect([...new Set(after.held.flatMap((reason) => reason.cases))].sort()).toEqual(held);
}, 30_000);

// Spec 017 check 5: approving the model's proposed name settles exactly the cases it alone held; the rest keep a reason.
test('approving alias:Prioriks moves only cases it held, and settles each one that nothing else holds', async () => {
  const { ops } = await api();
  const before = payloadOf(await ops([]));
  const waited = before.awaiting.find((item) => item.item.id === 'alias:Prioriks')!.cases;
  const heldOtherwise = new Set(before.held.filter((reason) => !('item' in reason && reason.item.id === 'alias:Prioriks')).flatMap((reason) => reason.cases));
  const after = payloadOf(
    await ops([{ item: { id: 'alias:Prioriks', version: 1 }, role: 'medical lead', basis: 'Priorix, transliterated; synthetic sign-off' }]),
  );
  expect(after.changes.cases.map((change) => change.case)).toEqual(waited.filter((id) => !heldOtherwise.has(id)));
  expect(after.changes.count).toBeGreaterThan(0);
  expect(after.awaiting.some((item) => item.item.id === 'alias:Prioriks')).toBe(false);
}, 30_000);

test("every other case's assessment is byte-identical under the approval", async () => {
  const { ops } = await api();
  const changed = payloadOf(await ops([MMR_II])).changes.cases.map((change) => change.case);
  const differs: string[] = [];
  for (const id of await generatedIds()) {
    const caseDir = join('data/generated', id);
    const without = JSON.stringify(await assessByCode(caseDir, { answers: [], travel: [], approvals: [] }));
    const withIt = JSON.stringify(await assessByCode(caseDir, { answers: [], travel: [], approvals: [RECORD as never] }));
    if (without !== withIt) differs.push(id);
  }
  expect(differs).toEqual(changed);
}, 30_000);

test('the same request gives a byte-identical payload, and each request writes one log line naming the reader, approvals and cases', async () => {
  const { ops, runs } = await api();
  const first = await ops([MMR_II]);
  expect((await ops([MMR_II])).text).toBe(first.text);
  const logs = await readdir(runs);
  expect(logs).toHaveLength(2);
  for (const log of logs) {
    const lines = (await readFile(join(runs, log), 'utf8')).trim().split('\n');
    // One line, and no model call: operations reads every case by code.
    expect(lines.map((line) => JSON.parse(line) as unknown)).toEqual([{ event: 'ops_run', reader: 'code', approvals: [RECORD], cases: 300 }]);
  }
}, 30_000);
