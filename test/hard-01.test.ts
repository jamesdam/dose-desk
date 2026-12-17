import { assessCase } from './cli.ts';
import { expect, test } from 'vitest';

// Acceptance check 1 (spec 001), with spec 003's walk: dose 1 counts; dose 2 needs review because 03/04/2025 has two readings.
test('hard-01: MMR dose 1 counts and dose 2 needs review because 03/04/2025 has two readings', () => {
  const assessment = JSON.parse(assessCase('hard-01').stdout);
  const product = { id: 'Priorix', version: 1 };
  const alias = { id: 'alias:Priorix', version: 1 };

  expect(assessment.kind).toBe('assessed');
  expect(assessment.rulesEvaluated.map((rule: { id: string }) => rule.id)).toEqual(['R2', 'R7', 'P2', 'P3', 'P5']);
  expect(assessment.entries.find((entry: { line: string }) => entry.line === 'S1-L3').readings).toEqual(['2025-02-11']);
  expect(assessment.verdicts).toEqual([
    ...['measles', 'mumps', 'rubella'].map((antigen) => ({
      line: 'S1-L3',
      antigen,
      because: { rules: [{ id: 'R2', version: 1 }], lines: ['S1-L3'], product, alias, dimensions: [] },
      status: 'counts',
    })),
    ...['measles', 'mumps', 'rubella'].map((antigen) => ({
      line: 'S1-L4',
      antigen,
      because: { rules: [{ id: 'R2', version: 1 }], lines: ['S1-L3', 'S1-L4'], product, alias, dimensions: ['date:S1-L4'] },
      status: 'needs_review',
      splitBy: ['date:S1-L4'],
      alternatives: [
        { dimension: 'date:S1-L4', reading: '2025-03-04', outcomes: ['does_not_count'], intervals: [{ from: 'S1-L3', days: 21 }] },
        { dimension: 'date:S1-L4', reading: '2025-04-03', outcomes: ['counts'], intervals: [{ from: 'S1-L3', days: 51 }] },
      ],
    })),
  ]);
  // Spec 003 check 10: one question, about the date that splits L4.
  expect(assessment.question).toEqual({
    policy: { id: 'conflicting-date', version: 1 },
    dimension: 'date:S1-L4',
    text: 'Booklet line 4 reads 03/04/2025. Is it 4 March or 3 April? Is there another date on that page that shows the format?',
    answers: ['2025-03-04', '2025-04-03', "I don't know"],
  });
  expect(assessment.awaitingApproval).toBeUndefined();
});

const statusesOfL4 = (options: string[]) => {
  const run = assessCase('hard-01', 'data/cases', options);
  expect(run.status).toBe(0);
  return JSON.parse(run.stdout).verdicts.flatMap((verdict: { line: string; status: string }) => (verdict.line === 'S1-L4' ? [verdict.status] : []));
};

// Spec 003 check 9: the nurse's answer pins the date, and the case reruns in code only.
test.each([
  ['2025-04-03', 'counts'],
  ['2025-03-04', 'does_not_count'],
])('hard-01 answered S1-L4=%s gives L4 %s for measles, mumps and rubella', (date, status) => {
  expect(statusesOfL4(['--answer', `S1-L4=${date}`])).toEqual([status, status, status]);
});

// Code review of PR 5, finding 1: L4's verdicts cite the answer, and the entry keeps both readings the booklet allows.
test('hard-01 answered cites the answer and keeps both readings', () => {
  const assessment = JSON.parse(assessCase('hard-01', 'data/cases', ['--answer', 'S1-L4=2025-04-03']).stdout);
  expect(assessment.entries.find((entry: { line: string }) => entry.line === 'S1-L4').readings).toEqual(['2025-03-04', '2025-04-03']);
  expect(assessment.verdicts.map((verdict: { line: string; because: { answers?: unknown } }) => [verdict.line, verdict.because.answers])).toEqual([
    ...Array(3).fill(['S1-L3', undefined]),
    ...Array(3).fill(['S1-L4', [{ line: 'S1-L4', reading: '2025-04-03' }]]),
  ]);
});

test('hard-01 answered "I don\'t know" is unchanged', () => {
  expect(assessCase('hard-01', 'data/cases', ['--answer', "S1-L4=I don't know"]).stdout).toBe(assessCase('hard-01').stdout);
});

test.each([
  ['an answer naming no entry', ['--answer', 'S1-L9=2025-04-03'], /S1-L9/],
  ['an answer naming no reading of the entry', ['--answer', 'S1-L4=2025-04-04'], /2025-04-04/],
  ['an answer that is neither a date nor "I don\'t know"', ['--answer', 'S1-L4=April'], /April/],
  ['two answers for one line', ['--answer', 'S1-L4=2025-04-03', '--answer', 'S1-L4=2025-03-04'], /S1-L4/],
  ['a travel input naming no entry', ['--travel', 'S1-L9'], /S1-L9/],
])('rejects %s with a non-zero exit', (_, options, message) => {
  const run = assessCase('hard-01', 'data/cases', options);
  expect(run.status).not.toBe(0);
  expect(run.stderr).toMatch(message);
});
