import { expect, test } from 'vitest';
import { assessCase, hard01Copy } from '../cli.ts';

// Invariant 9: same inputs, same assessment, byte for byte.
test.fails('two runs print byte-identical assessments', () => {
  const first = assessCase('hard-01');
  expect(first.status).toBe(0);
  expect(assessCase('hard-01').stdout).toBe(first.stdout);
});

test.fails('duplicating or reordering the pointers does not change a byte', async () => {
  const original = assessCase('hard-01').stdout;
  expect(JSON.parse(original).kind).toBe('assessed');

  const duplicated = await hard01Copy();
  await duplicated.editRecording((recording) => recording.entries.push({ ...recording.entries.at(-1) }));
  expect(assessCase('hard-01', duplicated.casesDir).stdout).toBe(original);

  const reversed = await hard01Copy();
  await reversed.editRecording((recording) => recording.entries.reverse());
  expect(assessCase('hard-01', reversed.casesDir).stdout).toBe(original);
});
