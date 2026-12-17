import { expect, test } from 'vitest';
import { decide } from '../../src/decide/inputs.ts';
import { ALIASES, PRODUCTS } from '../../src/knowledge/products.ts';
import { RULES } from '../../src/knowledge/rules.ts';
import { POLICIES } from '../../src/knowledge/policies.ts';
import type { Entry, IsoDate, LineId } from '../../src/types.ts';

const priorix = (line: LineId, ...readings: [IsoDate, ...IsoDate[]]): Entry => ({
  line,
  product: PRODUCTS.Priorix.key,
  alias: ALIASES['alias:Priorix'].key,
  antigens: PRODUCTS.Priorix.antigens,
  readings,
});
const varivax = (line: LineId, ...readings: [IsoDate, ...IsoDate[]]): Entry => ({
  line,
  product: PRODUCTS.VARIVAX.key,
  alias: ALIASES['alias:Varivax'].key,
  antigens: PRODUCTS.VARIVAX.antigens,
  readings,
});
const decided = (entries: Entry[]) => {
  // The booklet's written dates, which only the question's wording uses.
  const written = new Map(entries.map((entry) => [entry.line, `written on ${entry.line}`]));
  const assessment = decide(
    { kind: 'verified', entries, written, leads: [], links: [] },
    { dob: '2020-01-15', visit: '2034-12-31' },
    { answers: [], travel: [], approvals: [] },
  );
  if (assessment.kind !== 'assessed') throw new Error(`expected an assessment, got ${assessment.reason}`);
  return assessment;
};

// Spec 003 check 10: conflicting-date v1 asks about the date dimension in the most splitBy lists. L2's date splits its
// three MMR verdicts; L4's splits one varicella verdict.
test('the question asks about the date that splits the most verdicts', () => {
  const assessment = decided([
    priorix('S1-L1', '2021-02-11'),
    priorix('S1-L2', '2021-03-04', '2021-04-03'),
    varivax('S1-L3', '2021-06-01'),
    varivax('S1-L4', '2021-08-31', '2021-09-01'),
  ]);
  expect(assessment.question).toEqual({
    policy: POLICIES['conflicting-date'].key,
    dimension: 'date:S1-L2',
    text: 'Booklet line 2 reads written on S1-L2. Is it 4 March or 3 April? Is there another date on that page that shows the format?',
    answers: ['2021-03-04', '2021-04-03', "I don't know"],
  });
});

// Both dates split L2's three verdicts (21, 28, 28 or 35 days), so the tie goes to line order.
test('a tie goes to the earlier line', () => {
  const assessment = decided([priorix('S1-L1', '2021-02-01', '2021-02-08'), priorix('S1-L2', '2021-03-01', '2021-03-08')]);
  expect(assessment.verdicts.filter((verdict) => verdict.line === 'S1-L2').map((verdict) => 'splitBy' in verdict && verdict.splitBy)).toEqual(
    Array(3).fill(['date:S1-L1', 'date:S1-L2']),
  );
  expect(assessment.question?.dimension).toBe('date:S1-L1');
});

// A split caused only by proposed items asks nothing: only an approval can settle it, so the items are named instead.
test('a split by proposed items alone asks nothing and names the items awaiting approval', () => {
  const byP2 = decided([priorix('S1-L1', '2021-02-11'), priorix('S1-L2', '2021-03-08')]);
  expect([byP2.question, byP2.awaitingApproval]).toEqual([undefined, [RULES.P2.key]]);

  const mmrII: Entry = {
    line: 'S1-L1',
    readings: ['2021-02-11'],
    status: 'unsupported',
    policy: POLICIES['unknown-product'].key,
    awaitingApproval: ALIASES['alias:MMR-II'].key,
  };
  const byAlias = decided([mmrII, priorix('S1-L2', '2021-02-25')]);
  expect([byAlias.question, byAlias.awaitingApproval]).toEqual([undefined, [ALIASES['alias:MMR-II'].key, RULES.P1.key]]);
});
