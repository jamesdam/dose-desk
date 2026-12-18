import { mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { checkSummary, readSummary } from './recording-summary.ts';

// Spec 012 check 8: the summary is checked against the replay, not trusted.

const SUMMARY = {
  label: 'small',
  measured: 'once, at recording, 2026-12-18; historical, not re-measured by replay',
  price: { currency: 'USD', unit: 'per million tokens', input: 0.1, output: 0.5, readOn: '2026-12-18', kind: 'list price' },
  cases: 2,
  calls: 3,
  latencyMsPerCase: { median: 7000, p90: 9000, method: "nearest rank over each case's summed call latency, escalated cases included" },
};
const used = (input: number, output: number) => ({ inputTokens: { total: input }, outputTokens: { total: output } });
const REPLAY = { label: 'small', cases: 2, usage: [used(1000, 100), used(2000, 200), used(3000, 300)] };

async function written(summary: unknown) {
  const path = join(await mkdtemp(join(tmpdir(), 'summary-')), 'summary.json');
  await writeFile(path, JSON.stringify(summary));
  return path;
}

test('a summary that matches the replay gives its calls, tokens and list-price cost', async () => {
  const summary = await readSummary(await written(SUMMARY));
  expect(checkSummary(summary, REPLAY)).toEqual({ calls: 3, input: 6000, output: 600, cost: 6000 * 0.1e-6 + 600 * 0.5e-6 });
});

test.each([
  ['label', { ...REPLAY, label: 'mid' }, /label/],
  ['case count', { ...REPLAY, cases: 3 }, /cases/],
  ['call count', { ...REPLAY, usage: REPLAY.usage.slice(0, 2) }, /calls/],
])('a summary whose %s differs from the replay fails', async (_kind, replay, message) => {
  expect(() => checkSummary(SUMMARY as never, replay)).toThrow(message);
});

test('a replayed call after the first with no usage fails', () => {
  const replay = { ...REPLAY, usage: [used(1000, 100), used(2000, 200), { inputTokens: {}, outputTokens: {} }] };
  expect(() => checkSummary(SUMMARY as never, replay)).toThrow(/usage/);
});

test('a summary file of another shape is refused, naming itself', async () => {
  const path = await written({ ...SUMMARY, price: { input: 0.1 } });
  await expect(readSummary(path)).rejects.toThrow(/summary\.json/);
});
