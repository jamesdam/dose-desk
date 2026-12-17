import { mkdtemp, readdir, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { assessCase, caseCopy } from '../cli.ts';

// Invariant 7 (review C-F2): masking works line by line, so a name token split across two lines passes it in two
// fragments. Each source's masked text is scanned joined, before line labels are added or a line reaches the model.
test.each([
  ['parent.txt', 'Mother says Qu\ninn had a second MMR at a clinic in March 2025\n'],
  ['booklet.txt', 'Immunisation record for Qu\ninn\nMMR Priorix 10 Jan 2025\n'],
])('a name token split across two lines of %s is an identity_leak before any model call', async (source, text) => {
  const copy = await caseCopy('lead-01');
  await writeFile(join(copy.casesDir, 'lead-01', source), text);
  const runs = await mkdtemp(join(tmpdir(), 'runs-'));
  const run = assessCase('lead-01', copy.casesDir, [], runs);
  expect(JSON.parse(run.stdout)).toEqual({ kind: 'escalated', reason: 'identity_leak', lines: [] });
  const [file] = await readdir(runs);
  const log = await readFile(join(runs, String(file)), 'utf8');
  const events = log
    .trimEnd()
    .split('\n')
    .map((line) => (JSON.parse(line) as { event: string }).event);
  expect(events).toEqual(['run_started', 'blocked', 'run_finished']);
  expect(log).not.toMatch(/Qu\b|\binn\b/);
});
