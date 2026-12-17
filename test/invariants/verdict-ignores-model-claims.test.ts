import { expect, test } from 'vitest';
import { assessCase, hard01Copy } from '../cli.ts';

// Invariant 1: code decides the verdict. The model only points; what it claims beyond that is never read.
test.fails("changing the model's claimed dates, verdicts and narrative leaves the assessment byte-identical", async () => {
  const original = assessCase('hard-01').stdout;
  expect(JSON.parse(original).kind).toBe('assessed');

  const copy = await hard01Copy();
  await copy.editRecording((recording) => {
    recording.narrative = 'Both doses are valid; the series is complete.';
    for (const entry of recording.entries) {
      entry.claimedDate = '2025-04-03';
      entry.claimedVerdict = 'counts';
    }
  });
  expect(assessCase('hard-01', copy.casesDir).stdout).toBe(original);
});

test.fails('a pointer that is not the whole verbatim line is rejected', async () => {
  for (const text of ['MMR Priorix 3 April 2025', 'MMR Priorix']) {
    const copy = await hard01Copy();
    await copy.editRecording((recording) => {
      recording.entries.at(-1)!.text = text;
    });
    expect(JSON.parse(assessCase('hard-01', copy.casesDir).stdout)).toEqual({ kind: 'escalated', reason: 'pointer_rejected', lines: ['S1-L4'] });
  }
});

test.fails('dropping the L4 pointer is a coverage gap, which proves the edited recording is the one read', async () => {
  const copy = await hard01Copy();
  await copy.editRecording((recording) => {
    recording.entries = recording.entries.filter((entry) => entry.line !== 4);
  });
  expect(JSON.parse(assessCase('hard-01', copy.casesDir).stdout)).toEqual({ kind: 'escalated', reason: 'coverage_gap', lines: ['S1-L4'] });
});
