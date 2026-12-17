import { expect, test, vi } from 'vitest';
import { assess } from '../../src/decide/assess.ts';
import { ALIASES, PRODUCTS } from '../../src/knowledge/products.ts';
import type { Entry } from '../../src/types.ts';

// Invariant 6: a proposed rule's parameter never decides a verdict alone. Here P3's minimum age moves to 9 months.
vi.mock('../../src/knowledge/rules.ts', async (importOriginal) => {
  const rules = await importOriginal<typeof import('../../src/knowledge/rules.ts')>();
  return { ...rules, P3: { ...rules.P3, minAgeMonths: 9 } };
});

// R7 (Q11) covers a travel dose at "six to eleven months" by its own bounds, whatever P3 says.
test("changing P3's minimum age never changes an R7 verdict", () => {
  const dose: Entry = {
    line: 'S1-L3',
    product: PRODUCTS.Priorix.key,
    alias: ALIASES['alias:Priorix'].key,
    antigens: PRODUCTS.Priorix.antigens,
    readings: ['2025-01-10'],
  };
  const assessment = assess([dose], { dob: '2024-03-10', visit: '2025-05-20' }, ['S1-L3']);
  expect(assessment.kind === 'assessed' && assessment.verdicts.map((verdict) => [verdict.status, verdict.because.rules])).toEqual(
    Array(3).fill(['does_not_count', [{ id: 'R7', version: 1 }]]),
  );
});
