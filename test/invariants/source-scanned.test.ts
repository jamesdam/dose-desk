import { mkdtemp, readdir, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { assessCase, caseCopy } from '../cli.ts';

const BOOKLET = 'Immunisation record\nMMR Priorix 10 Jan 2025\n';
const PARENT = 'She is not sure about chickenpox\n';

// Invariant 7 (review C-F2, re-review C-F6): masking works line by line, so a name token split across lines passes it
// in fragments. The masked text is scanned joined, each source alone and all sources in prompt order, before line
// labels are added or a line reaches the model. Each case's split lines start with a marker the log must not hold.
test.each([
  ['two lines of parent.txt', { booklet: BOOKLET, parent: 'Mother says Qu\ninn had a second MMR in March 2025\n' }],
  ['two lines of booklet.txt', { booklet: `${BOOKLET}Seen by Qu\ninn\n`, parent: PARENT }],
  ['the last booklet line and the first parent line', { booklet: `${BOOKLET}Seen by Qu\n`, parent: `inn recalls a second MMR\n${PARENT}` }],
  ['three lines across both sources', { booklet: `${BOOKLET}Seen by Q\nu\n`, parent: `inn recalls a second MMR\n${PARENT}` }],
])('a name token split across %s is an identity_leak before any model call', async (_split, { booklet, parent }) => {
  const copy = await caseCopy('lead-01');
  await writeFile(join(copy.casesDir, 'lead-01', 'booklet.txt'), booklet);
  await writeFile(join(copy.casesDir, 'lead-01', 'parent.txt'), parent);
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
  expect(log).not.toMatch(/Qu\b|\binn\b|Seen by|Mother says|recalls/);
});
