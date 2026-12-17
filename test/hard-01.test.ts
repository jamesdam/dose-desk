import { execFileSync } from 'node:child_process';
import { expect, test } from 'vitest';

// Acceptance check 1 (spec 001): the hard case from booklet text to assessment.
test.fails('hard-01: MMR dose 2 needs review because 03/04/2025 has two readings', () => {
  const stdout = execFileSync(process.execPath, ['src/cli.ts', 'assess', 'hard-01'], { encoding: 'utf8' });
  const assessment = JSON.parse(stdout);

  expect(assessment.kind).toBe('assessed');
  expect(assessment.rulesEvaluated).toEqual([{ id: 'R2', version: 1 }]);
  expect(assessment.entries.find((entry: { line: string }) => entry.line === 'S1-L3').readings).toEqual(['2025-02-11']);
  expect(assessment.verdicts.filter((verdict: { line: string }) => verdict.line === 'S1-L3')).toEqual([]);
  expect(assessment.verdicts).toEqual(
    ['measles', 'mumps', 'rubella'].map((antigen) => ({
      line: 'S1-L4',
      antigen,
      previous: 'S1-L3',
      rule: { id: 'R2', version: 1 },
      status: 'needs_review',
      splitBy: ['date:S1-L4'],
      readings: [
        { date: '2025-03-04', intervalDays: 21, outcome: 'does_not_count' },
        { date: '2025-04-03', intervalDays: 51, outcome: 'counts' },
      ],
    })),
  );
});
