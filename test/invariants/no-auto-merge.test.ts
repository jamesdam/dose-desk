import { mkdtemp, readdir, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { assessCase, hard01Copy } from '../cli.ts';

const withDuplicates = async (possibleDuplicates: unknown, runs?: string) => {
  const copy = await hard01Copy();
  await copy.editRecording((recording) => {
    recording.possibleDuplicates = possibleDuplicates;
  });
  return assessCase('hard-01', copy.casesDir, [], runs).stdout;
};

// Spec 005 check 10 (invariant 5): a pair the final JSON names is listed under proposedLinks only when it is two
// different verified S1 entries, once, sorted; nothing is merged, so every other byte is the case's own.
test('a named pair of entries is proposed, sorted and once, and nothing else in the assessment changes', async () => {
  const stdout = await withDuplicates([
    ['S1-L4', 'S1-L3'],
    ['S1-L3', 'S1-L4'],
    ['S1-L3', 'S1-L3'],
    ['S1-L3', 'S1-L9'],
    ['S1-L2', 'S1-L3'],
    ['S2-L1', 'S1-L3'],
  ]);
  const { proposedLinks, ...rest } = JSON.parse(stdout) as Record<string, unknown>;
  expect(proposedLinks).toEqual([['S1-L3', 'S1-L4']]);
  expect(JSON.stringify(rest, null, 2) + '\n').toBe(assessCase('hard-01').stdout);
});

test('the order and repetition of named pairs do not change a byte', async () => {
  expect(await withDuplicates([['S1-L3', 'S1-L4']])).toBe(
    await withDuplicates([
      ['S1-L4', 'S1-L3'],
      ['S1-L4', 'S1-L3'],
    ]),
  );
});

// Review C-F3: a malformed list is an unreadable answer, decided at the final-answer boundary, and the run ends logged.
test('possible duplicates that are not pairs of line ids escalate answer_unreadable, with the run logged to its end', async () => {
  const runs = await mkdtemp(join(tmpdir(), 'runs-'));
  expect(JSON.parse(await withDuplicates([['S1-L3']], runs))).toEqual({ kind: 'escalated', reason: 'answer_unreadable', lines: [] });
  const [file] = await readdir(runs);
  const log = (await readFile(join(runs, String(file)), 'utf8')).trimEnd().split('\n');
  expect(JSON.parse(log.at(-1)!)).toMatchObject({ event: 'run_finished', assessment: { kind: 'escalated', reason: 'answer_unreadable' } });
});
