import { expect, test } from 'vitest';
import { decide } from '../../src/decide/inputs.ts';
import { ALIASES, PRODUCTS } from '../../src/knowledge/products.ts';
import { RULES } from '../../src/knowledge/rules.ts';
import type { Entry, IsoDate, LineId } from '../../src/types.ts';

const priorix = (line: LineId, ...readings: [IsoDate, ...IsoDate[]]): Entry => ({
  line,
  product: PRODUCTS.Priorix.key,
  alias: ALIASES['alias:Priorix'].key,
  antigens: PRODUCTS.Priorix.antigens,
  readings,
});
const P5 = { item: RULES.P5.key, role: 'medical lead', basis: 'Synthetic sign-off for the test', date: '2026-12-17', simulated: true } as const;

// Spec 003 check 9: decide is pure. Here it runs on in-memory evidence with an answer, a travel input and an approval,
// and no case directory: a travel dose at 8 months doesn't count (R7), and the answered dose counts, relying on P5.
test('decide reruns in memory with answers, travel and approvals', () => {
  const entries = [priorix('S1-L1', '2020-09-15'), priorix('S1-L2', '2021-02-03', '2021-03-02')];
  const evidence = {
    kind: 'verified',
    entries,
    written: new Map([
      ['S1-L1', '15 Sep 2020'],
      ['S1-L2', '03/02/2021'],
    ] as const),
  } as const;
  const assessment = decide(
    evidence,
    { dob: '2020-01-15', visit: '2021-12-31' },
    { answers: [{ line: 'S1-L2', reading: '2021-03-02' }], travel: ['S1-L1'], approvals: [P5] },
  );
  expect(
    assessment.kind === 'assessed' &&
      assessment.verdicts.map(({ line, status, because }) => [line, status, because.rules.map(({ id }) => id), because.approvals]),
  ).toEqual([...Array(3).fill(['S1-L1', 'does_not_count', ['R7'], undefined]), ...Array(3).fill(['S1-L2', 'counts', ['R2'], [RULES.P5.key]])]);
});
