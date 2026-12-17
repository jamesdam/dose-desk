import { expect, test } from 'vitest';
import { assess } from '../../src/decide/assess.ts';
import { ALIASES, PRODUCTS } from '../../src/knowledge/products.ts';
import type { Knowledge } from '../../src/decide/assess.ts';
import { RULES, type Rules } from '../../src/knowledge/rules.ts';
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
  const assessment = assess([dose], { dob: '2024-03-10', visit: '2025-05-20' }, ['S1-L3'], [], VARIANT);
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
  const assessment = assess(entries, { dob: '2020-05-10', visit: '2025-12-31' }, [], [], VARIANT);
  const third = assessment.kind === 'assessed' ? assessment.verdicts.find((verdict) => verdict.line === 'S1-L3') : undefined;
  expect(third).toMatchObject({ status: 'needs_review', splitBy: ['rule:P4'] });
});

// Code review of PR 4, finding 2: a 19-day MMR gap is settled does_not_count; with P2's grace widened to nine days it
// falls in the grace band, so it turns needs_review split by P2 itself, never counts.
test("widening P2's grace flags a gap by P2, and never counts it", () => {
  const priorix = (line: Entry['line'], date: string): Entry => ({
    line,
    product: PRODUCTS.Priorix.key,
    alias: ALIASES['alias:Priorix'].key,
    antigens: PRODUCTS.Priorix.antigens,
    readings: [date],
  });
  const entries = [priorix('S1-L1', '2021-01-15'), priorix('S1-L2', '2021-02-03')];
  const child = { dob: '2020-01-15', visit: '2034-12-31' };
  /** L2's verdicts: each status, or for needs_review what splits it. */
  const second = (knowledge: Knowledge) => {
    const assessment = assess(entries, child, [], [], knowledge);
    if (assessment.kind !== 'assessed') throw new Error(`expected an assessment, got ${assessment.reason}`);
    return assessment.verdicts.filter((verdict) => verdict.line === 'S1-L2').map((verdict) => ('splitBy' in verdict ? verdict.splitBy : verdict.status));
  };
  expect(second(CURRENT)).toEqual(Array(3).fill('does_not_count'));
  expect(second({ ...CURRENT, rules: { ...RULES, P2: { ...RULES.P2, graceDays: 9 } } })).toEqual(Array(3).fill(['rule:P2']));
});

// Code review of PR 4, finding 4: a variant moves only a proposed rule's threshold; an approved rule and every version
// key stay as the table has them, so neither can drift at the engine's knowledge argument.
test('a variant can move only a proposed threshold', () => {
  // @ts-expect-error R2 is approved: its minimum interval is the table's.
  const approvedDrift: Rules = { ...RULES, R2: { ...RULES.R2, minIntervalDays: 21 } };
  // @ts-expect-error A rule's version is the table's.
  const versionDrift: Rules = { ...RULES, P2: { ...RULES.P2, key: { id: 'P2', version: 3 } } };
  expect([approvedDrift.R2.minIntervalDays, versionDrift.P2.key.version]).toEqual([21, 3]);
});
