import { expect, test } from 'vitest';
import { assessCase, hard01Copy } from '../cli.ts';

const withDuplicates = async (possibleDuplicates: unknown[]) => {
  const copy = await hard01Copy();
  await copy.editRecording((recording) => {
    recording.possibleDuplicates = possibleDuplicates;
  });
  return assessCase('hard-01', copy.casesDir).stdout;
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
