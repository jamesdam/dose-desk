import { expect, test } from 'vitest';
import { assess } from '../../src/decide/assess.ts';
import { decide } from '../../src/decide/inputs.ts';
import { POLICIES } from '../../src/knowledge/policies.ts';
import { ALIASES, PRODUCTS } from '../../src/knowledge/products.ts';
import { RULES } from '../../src/knowledge/rules.ts';
import type { Antigen, Child, Entry, IsoDate, LineId } from '../../src/types.ts';
import { CURRENT } from '../knowledge/current.ts';

const priorix = (line: LineId, date: IsoDate): Entry => ({
  line,
  product: PRODUCTS.Priorix.key,
  alias: ALIASES['alias:Priorix'].key,
  antigens: PRODUCTS.Priorix.antigens,
  readings: [date],
});
const varivax = (line: LineId, date: IsoDate): Entry => ({
  line,
  product: PRODUCTS.VARIVAX.key,
  alias: ALIASES['alias:Varivax'].key,
  antigens: PRODUCTS.VARIVAX.antigens,
  readings: [date],
});
const planOf = (entries: Entry[], child: Child, antigen: Antigen) => {
  const assessment = assess(entries, child, [], [], CURRENT);
  if (assessment.kind !== 'assessed') throw new Error(`expected an assessment, got ${assessment.reason}`);
  return assessment.plan.find((plan) => plan.antigen === antigen)!;
};

// Decision 5: a planned dose 2 uses R2 from dose 1, so it can fall before R1's 15 months, and is flagged with R1;
// MMRV is offered for dose 2 only from 15 months (R5 v2, Q8).
test('a dose 2 due before 15 months is flagged with R1, and MMRV is offered only from 15 months', () => {
  const dose1 = [priorix('S1-L1', '2021-01-15')];
  expect(planOf(dose1, { dob: '2020-01-15', visit: '2021-02-15' }, 'measles')).toEqual({
    antigen: 'measles',
    status: 'due',
    dose: 2,
    earliest: '2021-02-12',
    vaccines: ['MMR'],
    flags: [RULES.R1.key],
    because: { rules: [RULES.R1.key, RULES.R2.key, RULES.R5.key], lines: ['S1-L1'], child: ['dob', 'visit'], dimensions: [] },
  });
  expect(planOf(dose1, { dob: '2020-01-15', visit: '2021-04-15' }, 'measles')).toMatchObject({ vaccines: ['MMR', 'MMRV'], flags: [RULES.R1.key] });
});

// ADR 0006: an unsupported entry could be another dose, so no plan is confident while one is in the history.
test('an unsupported entry makes the plan needs_review, naming its line', () => {
  const unsupported: Entry = { line: 'S1-L2', readings: ['2021-03-01'], status: 'unsupported', policy: POLICIES['unknown-product'].key };
  expect(planOf([priorix('S1-L1', '2021-01-15'), unsupported], { dob: '2020-01-15', visit: '2021-06-01' }, 'measles')).toMatchObject({
    status: 'needs_review',
    because: { lines: ['S1-L1', 'S1-L2'] },
  });
});

// When the worlds disagree on the dose count, the plan is needs_review split by what decides it: here P4, under 13 and
// 2 months apart, decides whether varicella dose 2 counted.
test('worlds that disagree on the dose count make the plan needs_review, split by the dimension', () => {
  const plan = planOf([varivax('S1-L1', '2021-01-15'), varivax('S1-L2', '2021-03-15')], { dob: '2020-01-15', visit: '2021-06-01' }, 'varicella');
  expect(plan).toMatchObject({ status: 'needs_review', splitBy: ['rule:P4'] });
});

// Spec 003 check 11: a dose at 9 months, then two MMR doses. With P3 in force the later two count; out of force the
// first two count and the third is extraneous. Either way the series is complete, so the plan is settled with no question.
test('a dose at 9 months followed by two MMR doses has a settled, complete plan and no question', () => {
  const entries = [priorix('S1-L1', '2020-10-15'), priorix('S1-L2', '2021-01-20'), priorix('S1-L3', '2021-03-01')];
  const written = new Map(entries.map((entry) => [entry.line, entry.readings[0]]));
  const assessment = decide({ kind: 'verified', entries, written }, { dob: '2020-01-15', visit: '2021-06-01' }, { answers: [], travel: [], approvals: [] });
  if (assessment.kind !== 'assessed') throw new Error(`expected an assessment, got ${assessment.reason}`);
  expect(assessment.plan.filter((plan) => plan.antigen !== 'varicella').map((plan) => plan.status)).toEqual(['complete', 'complete', 'complete']);
  expect(assessment.question).toBeUndefined();
});
