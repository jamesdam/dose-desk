import { assessCase } from './cli.ts';
import { expect, test } from 'vitest';

const [P5, R1, R2, R5, R6] = [
  { id: 'P5', version: 1 },
  { id: 'R1', version: 1 },
  { id: 'R2', version: 1 },
  { id: 'R5', version: 2 },
  { id: 'R6', version: 1 },
];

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

// Spec 003 check 11: answered "4 March", dose 2 doesn't count, so it is repeated: from 4 March under P5 in force
// (2025-04-01), from 11 Feb out of force (2025-03-11); the counts agree, so the later date, valid in every world, is shown,
// citing P5 and the answered date that set the baseline. Varicella has no dose yet: dose 1 under R1. MMRV would give
// both, so each row offering it is flagged for consent at 23 months (R6).
test('hard-01 answered "4 March" plans a repeat from 2025-04-01', () => {
  const { plan } = JSON.parse(assessCase('hard-01', 'data/cases', ['--answer', 'S1-L4=2025-03-04']).stdout);
  const child = ['dob', 'visit'];
  expect(plan[0]).toEqual({
    antigen: 'measles',
    status: 'due',
    dose: 2,
    earliest: '2025-04-01',
    vaccines: ['MMR', 'MMRV'],
    flags: [R6],
    because: {
      rules: [P5, R2, R5, R6],
      lines: ['S1-L3', 'S1-L4'],
      child,
      dimensions: ['date:S1-L4', 'rule:P5'],
      answers: [{ line: 'S1-L4', reading: '2025-03-04' }],
    },
  });
  expect(plan[3]).toEqual({
    antigen: 'varicella',
    status: 'due',
    dose: 1,
    earliest: '2024-06-15',
    vaccines: ['VAR', 'MMRV'],
    flags: [R6],
    because: { rules: [R1, R5, R6], lines: [], child, dimensions: [] },
  });
});

test('hard-01 unanswered plans nothing for MMR: whether dose 2 counted turns on the date', () => {
  const { plan } = JSON.parse(assessCase('hard-01').stdout);
  expect(plan.slice(0, 3).map(({ status, splitBy }: { status: string; splitBy: string[] }) => [status, splitBy])).toEqual(
    Array(3).fill(['needs_review', ['date:S1-L4']]),
  );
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
