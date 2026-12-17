import { expect, test } from 'vitest';
import { decide } from '../../src/decide/inputs.ts';
import { ALIASES, PRODUCTS } from '../../src/knowledge/products.ts';
import { POLICIES } from '../../src/knowledge/policies.ts';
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
    leads: [],
    links: [],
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
      assessment.verdicts.map(({ line, status, because }) => [line, status, because.rules.map(({ id }) => id), because.approvals, because.answers]),
  ).toEqual([
    ...Array(3).fill(['S1-L1', 'does_not_count', ['R7'], undefined, undefined]),
    ...Array(3).fill(['S1-L2', 'counts', ['R2'], [RULES.P5.key], [{ line: 'S1-L2', reading: '2021-03-02' }]]),
  ]);
  // The answer pins the date; the evidence keeps both readings.
  expect(assessment.kind === 'assessed' && assessment.entries).toEqual(entries);
});

const decideWith = (entries: Entry[], visit: IsoDate, answers: { line: LineId; reading: IsoDate }[]) =>
  decide(
    { kind: 'verified', entries, written: new Map(entries.map((entry) => [entry.line, `written on ${entry.line}`])), leads: [], links: [] },
    { dob: '2020-01-15', visit },
    {
      answers,
      travel: [],
      approvals: [],
    },
  );

// Code review of PR 5, finding 1: a verdict cites the answer it relied on, even when the answered line isn't one of its
// lines. Answered 2 Nov, the unsupported L1 comes after L2, which then counts as a first dose.
test('a verdict an answer settled cites it', () => {
  const unsupported: Entry = { line: 'S1-L1', readings: ['2021-02-11', '2021-11-02'], status: 'unsupported', policy: POLICIES['unknown-product'].key };
  const assessment = decideWith([unsupported, priorix('S1-L2', '2021-02-25')], '2021-12-31', [{ line: 'S1-L1', reading: '2021-11-02' }]);
  expect(assessment.kind === 'assessed' && assessment.verdicts.map(({ status, because }) => [status, because.answers])).toEqual(
    Array(3).fill(['counts', [{ line: 'S1-L1', reading: '2021-11-02' }]]),
  );
});

// An answer can't rule out a reading the child's dates make impossible: that reading is still a data error.
test('an answer leaves an impossible reading escalated', () => {
  const entries = [priorix('S1-L1', '2021-02-11'), priorix('S1-L2', '2021-03-04', '2021-04-03')];
  expect(decideWith(entries, '2021-03-20', [{ line: 'S1-L2', reading: '2021-03-04' }])).toMatchObject({
    kind: 'escalated',
    reason: 'outside_child_dates',
    lines: ['S1-L2'],
  });
});

// Code review of PR 5, finding 2: fail loudly. A travel input on a dose R7 can never apply to is an error, and so is a
// question whose date the evidence doesn't hold as written.
test('travel naming a dose with no measles antigen is an error', () => {
  const varicella: Entry = {
    line: 'S1-L1',
    product: PRODUCTS.VARIVAX.key,
    alias: ALIASES['alias:Varivax'].key,
    antigens: PRODUCTS.VARIVAX.antigens,
    readings: ['2020-09-15'],
  };
  const evidence = { kind: 'verified', entries: [varicella], written: new Map([['S1-L1', '15 Sep 2020']] as const), leads: [], links: [] } as const;
  expect(() => decide(evidence, { dob: '2020-01-15', visit: '2021-12-31' }, { answers: [], travel: ['S1-L1'], approvals: [] })).toThrow(/S1-L1.*measles/);
});

test('a question about a date with no written form is an error, never worded with a gap', () => {
  const entries = [priorix('S1-L1', '2021-02-11'), priorix('S1-L2', '2021-03-04', '2021-04-03')];
  const evidence = { kind: 'verified', entries, written: new Map([['S1-L1', '11 Feb 2021']] as const), leads: [], links: [] } as const;
  expect(() => decide(evidence, { dob: '2020-01-15', visit: '2021-12-31' }, { answers: [], travel: [], approvals: [] })).toThrow(/S1-L2/);
});
