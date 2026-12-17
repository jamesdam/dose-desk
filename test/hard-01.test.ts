import { assessCase } from './cli.ts';
import { expect, test } from 'vitest';

// Acceptance check 1 (spec 001): the hard case from booklet text to assessment.
test('hard-01: MMR dose 2 needs review because 03/04/2025 has two readings', () => {
  const stdout = assessCase('hard-01').stdout;
  const assessment = JSON.parse(stdout);

  expect(assessment.kind).toBe('assessed');
  expect(assessment.rulesEvaluated).toEqual([{ id: 'R2', version: 1 }]);
  expect(assessment.entries.find((entry: { line: string }) => entry.line === 'S1-L3').readings).toEqual(['2025-02-11']);
  expect(assessment.verdicts.filter((verdict: { line: string }) => verdict.line === 'S1-L3')).toEqual([]);
  expect(assessment.verdicts).toEqual(
    ['measles', 'mumps', 'rubella'].map((antigen) => ({
      line: 'S1-L4',
      antigen,
      because: { rules: [{ id: 'R2', version: 1 }], lines: ['S1-L3', 'S1-L4'], product: { id: 'Priorix', version: 1 }, dimensions: ['date:S1-L4'] },
      status: 'needs_review',
      splitBy: ['date:S1-L4'],
      alternatives: [
        { dimension: 'date:S1-L4', reading: '2025-03-04', outcomes: ['does_not_count'] },
        { dimension: 'date:S1-L4', reading: '2025-04-03', outcomes: ['counts'] },
      ],
    })),
  );
});
