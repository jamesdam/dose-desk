import { assessCase } from './cli.ts';
import { expect, test } from 'vitest';

// Acceptance check 1 (spec 001), with spec 003's walk: dose 1 counts; dose 2 needs review because 03/04/2025 has two readings.
test('hard-01: MMR dose 1 counts and dose 2 needs review because 03/04/2025 has two readings', () => {
  const assessment = JSON.parse(assessCase('hard-01').stdout);
  const dimensions = ['date:S1-L4', 'rule:P2', 'rule:P3', 'rule:P5'];
  const product = { id: 'Priorix', version: 1 };

  expect(assessment.kind).toBe('assessed');
  expect(assessment.rulesEvaluated.map((rule: { id: string }) => rule.id)).toEqual(['R2', 'R7', 'P2', 'P3', 'P5']);
  expect(assessment.entries.find((entry: { line: string }) => entry.line === 'S1-L3').readings).toEqual(['2025-02-11']);
  expect(assessment.verdicts).toEqual([
    ...['measles', 'mumps', 'rubella'].map((antigen) => ({
      line: 'S1-L3',
      antigen,
      because: { rules: [{ id: 'R2', version: 1 }], lines: ['S1-L3'], product, dimensions },
      status: 'counts',
    })),
    ...['measles', 'mumps', 'rubella'].map((antigen) => ({
      line: 'S1-L4',
      antigen,
      because: { rules: [{ id: 'R2', version: 1 }], lines: ['S1-L3', 'S1-L4'], product, dimensions },
      status: 'needs_review',
      splitBy: ['date:S1-L4'],
      alternatives: [
        { dimension: 'date:S1-L4', reading: '2025-03-04', outcomes: ['does_not_count'], intervals: [{ from: 'S1-L3', days: 21 }] },
        { dimension: 'date:S1-L4', reading: '2025-04-03', outcomes: ['counts'], intervals: [{ from: 'S1-L3', days: 51 }] },
      ],
    })),
  ]);
});
