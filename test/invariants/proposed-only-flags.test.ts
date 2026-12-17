import { expect, test } from 'vitest';
import { assess } from '../../src/decide/assess.ts';
import { ALIASES, PRODUCTS } from '../../src/knowledge/products.ts';
import type { Knowledge } from '../../src/decide/assess.ts';
import { RULES } from '../../src/knowledge/rules.ts';
import type { Entry } from '../../src/types.ts';
import { CURRENT } from '../knowledge/current.ts';

// Invariant 6: a proposed rule's parameter never decides a verdict alone. Here P3's minimum age moves to 9 months and
// P4's minimum interval to 27 days, passed to the engine as a variant of the knowledge base.
const VARIANT: Knowledge = { ...CURRENT, rules: { ...RULES, P3: { ...RULES.P3, minAgeMonths: 9 }, P4: { ...RULES.P4, minIntervalDays: 27 } } };

// R7 (Q11) covers a travel dose at "six to eleven months" by its own bounds, whatever P3 says.
test("changing P3's minimum age never changes an R7 verdict", () => {
  const dose: Entry = {
    line: 'S1-L3',
    product: PRODUCTS.Priorix.key,
    alias: ALIASES['alias:Priorix'].key,
    antigens: PRODUCTS.Priorix.antigens,
    readings: ['2025-01-10'],
  };
  const assessment = assess([dose], { dob: '2024-03-10', visit: '2025-05-20' }, ['S1-L3'], VARIANT);
  expect(assessment.kind === 'assessed' && assessment.verdicts.map((verdict) => [verdict.status, verdict.because.rules])).toEqual(
    Array(3).fill(['does_not_count', [{ id: 'R7', version: 1 }]]),
  );
});

// The history in assess.test.ts whose dose 3 turns on an undecided 27-day dose 2: with P4 accepting 27 days it is still
// needs_review naming P4, so moving P4's threshold across that gap never settles dose 3.
test("moving P4's threshold across an undecided dose keeps the later dose under review", () => {
  const varivax = (line: Entry['line'], date: string): Entry => ({
    line,
    product: PRODUCTS.VARIVAX.key,
    alias: ALIASES['alias:Varivax'].key,
    antigens: PRODUCTS.VARIVAX.antigens,
    readings: [date],
  });
  const entries = [varivax('S1-L1', '2025-01-01'), varivax('S1-L2', '2025-01-28'), varivax('S1-L3', '2025-05-01')];
  const assessment = assess(entries, { dob: '2020-05-10', visit: '2025-12-31' }, [], VARIANT);
  const third = assessment.kind === 'assessed' ? assessment.verdicts.find((verdict) => verdict.line === 'S1-L3') : undefined;
  expect(third).toMatchObject({ status: 'needs_review', splitBy: ['rule:P4'] });
});
