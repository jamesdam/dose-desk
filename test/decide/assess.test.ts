import { expect, test } from 'vitest';
import { assess } from '../../src/decide/assess.ts';
import type { Child, Entry, IsoDate, LineId, Verdict } from '../../src/types.ts';
import { CURRENT } from '../knowledge/current.ts';

const mmr = (line: LineId, ...readings: [IsoDate, ...IsoDate[]]): Entry => ({
  line,
  product: { id: 'Priorix', version: 1 },
  alias: { id: 'alias:Priorix', version: 1 },
  antigens: ['measles', 'mumps', 'rubella'],
  readings,
});
const varivax = (line: LineId, ...readings: [IsoDate, ...IsoDate[]]): Entry => ({
  line,
  product: { id: 'VARIVAX', version: 1 },
  alias: { id: 'alias:Varivax', version: 1 },
  antigens: ['varicella'],
  readings,
});
const R2 = { id: 'R2', version: 1 };
/** A verdict's status, or for needs_review its split and each alternative's outcomes. */
const shapeOf = (verdict: Verdict) =>
  verdict.status === 'needs_review'
    ? { splitBy: verdict.splitBy, alternatives: verdict.alternatives.map(({ dimension, reading, outcomes }) => [dimension, reading, outcomes]) }
    : { status: verdict.status, rules: verdict.because.rules };
const lastShape = (entries: Entry[], child: Child) => {
  const assessment = assess(entries, child, [], [], CURRENT);
  return assessment.kind === 'assessed' ? assessment.verdicts.filter((verdict) => verdict.line === entries.at(-1)!.line).map(shapeOf) : assessment;
};
const P4_SPLIT = (inForce: string) => ({
  splitBy: ['rule:P4'],
  alternatives: [
    ['rule:P4', 'in force', [inForce]],
    ['rule:P4', 'out of force', ['undecided']],
  ],
});
const CHILD: Child = { dob: '2023-06-15', visit: '2025-12-31' };
const statusesOf = (entries: Entry[], child = CHILD, travel: LineId[] = []) => {
  const assessment = assess(entries, child, travel, [], CURRENT);
  return assessment.kind === 'assessed' ? assessment.verdicts.map((verdict) => verdict.status) : assessment;
};

// R2, NCIS p3 Q5: catch-up MMR is a "2-dose series at least 4 weeks apart". 23 days is outside P2's grace.
test('R2: a second dose 23 days after the first does not count; 28 and 51 days count', () => {
  expect(statusesOf([mmr('S1-L1', '2025-02-11'), mmr('S1-L2', '2025-03-06')])).toEqual([...Array(3).fill('counts'), ...Array(3).fill('does_not_count')]);
  expect(statusesOf([mmr('S1-L1', '2025-02-11'), mmr('S1-L2', '2025-03-11')])).toEqual(Array(6).fill('counts'));
  expect(statusesOf([mmr('S1-L1', '2025-02-11'), mmr('S1-L2', '2025-04-03')])).toEqual(Array(6).fill('counts'));
});

// Spec 003 check 2: a repeat gap of 24-27 days meets R2 only with P2's proposed 4-day grace, so it is needs_review naming P2.
test.each(['2025-03-07', '2025-03-10'])('a second dose on %s, 24 or 27 days after the first, is needs_review split by P2', (date) => {
  const assessment = assess([mmr('S1-L1', '2025-02-11'), mmr('S1-L2', date)], CHILD, [], [], CURRENT);
  const second = assessment.kind === 'assessed' ? assessment.verdicts.filter((verdict) => verdict.line === 'S1-L2') : [];
  expect(second.map((verdict) => verdict.status === 'needs_review' && [verdict.antigen, verdict.splitBy])).toEqual(
    ['measles', 'mumps', 'rubella'].map((antigen) => [antigen, ['rule:P2']]),
  );
});

// Spec 003 check 2: a first dose has no approved minimum age; it counts under R2's series. P3 is evaluated, but at 12
// months or older it can't change the dose, so the trace names no dimension (check 3).
test('a first dose at 12 months or older counts, citing R2 and its alias, with no dimension in its trace', () => {
  const assessment = assess([mmr('S1-L3', '2025-02-11')], CHILD, [], [], CURRENT);
  expect(assessment.kind === 'assessed' && assessment.rulesEvaluated.map((rule) => rule.id)).toContain('P3');
  expect(assessment.kind === 'assessed' && assessment.verdicts[0]).toEqual({
    line: 'S1-L3',
    antigen: 'measles',
    because: { rules: [R2], lines: ['S1-L3'], product: { id: 'Priorix', version: 1 }, alias: { id: 'alias:Priorix', version: 1 }, dimensions: [] },
    status: 'counts',
  });
});

// P3 is proposed (F3, F5): a dose before the first birthday is needs_review naming it, unless R7's travel input decides.
test('a first dose under 12 months is needs_review naming P3; given for travel at 6-11 months, R7 settles it', () => {
  const child: Child = { dob: '2024-06-15', visit: '2025-12-31' };
  const early = [mmr('S1-L3', '2025-03-01')];
  expect(statusesOf(early, child)).toEqual(Array(3).fill('needs_review'));
  const assessment = assess(early, child, [], [], CURRENT);
  expect(assessment.kind === 'assessed' && 'splitBy' in assessment.verdicts[0]! && assessment.verdicts[0].splitBy).toEqual(['rule:P3']);
  expect(statusesOf(early, child, ['S1-L3'])).toEqual(Array(3).fill('does_not_count'));
  const travelled = assess(early, child, ['S1-L3'], [], CURRENT);
  expect(travelled.kind === 'assessed' && travelled.verdicts[0]!.because).toMatchObject({
    rules: [{ id: 'R7', version: 1 }],
    travel: ['S1-L3'],
    dimensions: [],
  });
});

// P5 (F6, F7): CDSi measures from the previous dose, counted or not; out of force, from the last dose that counted.
test('a third dose 28 days or more after the last counted dose but under 28 after an invalid one is needs_review naming P5', () => {
  const doses = [mmr('S1-L1', '2025-02-01'), mmr('S1-L2', '2025-02-22'), mmr('S1-L3', '2025-03-13')];
  const assessment = assess(doses, CHILD, [], [], CURRENT);
  const third = assessment.kind === 'assessed' ? assessment.verdicts.find((verdict) => verdict.line === 'S1-L3') : undefined;
  expect(third).toMatchObject({ status: 'needs_review', splitBy: ['rule:P5'], because: { lines: ['S1-L1', 'S1-L2', 'S1-L3'], dimensions: ['rule:P5'] } });
});

// Spec 003 decision 1: a same-day entry is a previous dose (F7), so it is 0 days from its baseline under either reading of P5.
test('a same-day duplicate settles does_not_count and names the other line', () => {
  const assessment = assess([mmr('S1-L3', '2025-02-11'), mmr('S1-L4', '2025-02-11')], CHILD, [], [], CURRENT);
  expect(assessment.kind === 'assessed' && assessment.verdicts.find((verdict) => verdict.line === 'S1-L4')).toMatchObject({
    status: 'does_not_count',
    because: { rules: [R2], lines: ['S1-L3', 'S1-L4'] },
  });
});

// Spec 003 decision 1 holds for a duplicate of any counting dose, judged before the series count, in every world.
test.each([
  { name: 'of a counting second dose', dates: ['2025-01-02', '2025-03-03', '2025-03-03'], lines: ['S1-L2', 'S1-L3'] },
  { name: 'of a 26-day second dose that P2 splits', dates: ['2025-01-02', '2025-01-28', '2025-01-28'], lines: ['S1-L1', 'S1-L2', 'S1-L3'] },
  { name: 'of a third dose that P5 splits', dates: ['2025-03-01', '2025-03-22', '2025-03-29', '2025-03-29'], lines: ['S1-L3', 'S1-L4'] },
])('a same-day duplicate $name settles does_not_count, naming the other line', ({ dates, lines }) => {
  const entries = dates.map((date, index) => mmr(`S1-L${index + 1}`, date));
  const duplicate = entries.at(-1)!.line;
  const assessment = assess(entries, CHILD, [], [], CURRENT);
  const verdicts = assessment.kind === 'assessed' ? assessment.verdicts.filter((verdict) => verdict.line === duplicate) : [];
  expect(verdicts.map(({ status, because }) => [status, because.lines])).toEqual(Array(3).fill(['does_not_count', lines]));
});

// ADR 0003: a dose after the series is complete is extraneous, not counted and not repeated.
test('a dose after two that count is extraneous, naming the doses that counted', () => {
  const assessment = assess([mmr('S1-L1', '2025-01-02'), mmr('S1-L2', '2025-03-03'), mmr('S1-L3', '2025-05-02')], CHILD, [], [], CURRENT);
  const verdicts = assessment.kind === 'assessed' ? assessment.verdicts : [];
  expect(verdicts.map((verdict) => verdict.status)).toEqual([...Array(6).fill('counts'), ...Array(3).fill('extraneous')]);
  expect(verdicts.at(-1)!.because).toMatchObject({ rules: [R2], lines: ['S1-L1', 'S1-L2', 'S1-L3'] });
});

// R3 v2 (Q6, spec 003 decision 2): under 13, a dose 2 three calendar months or more after dose 1 counts. A shorter gap,
// a same-day entry included, has no approved rule: P4 decides it in force, and out of force it is undecided.
test.each([
  { gap: '3 months', second: '2025-05-11', shape: { status: 'counts', rules: [{ id: 'R3', version: 2 }] } },
  { gap: '3 months less a day', second: '2025-05-10', shape: P4_SPLIT('counts') },
  { gap: 'no days (same day)', second: '2025-02-11', shape: P4_SPLIT('does_not_count') },
])('a varicella dose 2 under 13 after $gap', ({ second, shape }) => {
  expect(lastShape([varivax('S1-L1', '2025-02-11'), varivax('S1-L2', second)], { dob: '2020-05-10', visit: '2025-12-31' })).toEqual([shape]);
});

// Invariant 3: an undecided dose may yet count or not, so a later dose whose verdict turns on it is needs_review naming
// P4 and that dose. Here dose 3 is extraneous if the 27-day dose 2 counts and counts if it doesn't.
test('a dose after an undecided one is needs_review when its verdict depends on whether that one counted', () => {
  const entries = [varivax('S1-L1', '2025-01-01'), varivax('S1-L2', '2025-01-28'), varivax('S1-L3', '2025-05-01')];
  const assessment = assess(entries, { dob: '2020-05-10', visit: '2025-12-31' }, [], [], CURRENT);
  const third = assessment.kind === 'assessed' ? assessment.verdicts.find((verdict) => verdict.line === 'S1-L3')! : undefined;
  expect(third && shapeOf(third)).toEqual({
    splitBy: ['rule:P4'],
    alternatives: [
      ['rule:P4', 'in force', ['counts']],
      ['rule:P4', 'out of force', ['undecided']],
    ],
  });
  expect(third?.because).toMatchObject({ lines: ['S1-L1', 'S1-L2', 'S1-L3'], dimensions: ['rule:P4', 'rule:P5'] });
});

// R4 (Q7) is the band for "Age 13-17 years" on the dose date: 28 days counts on the 13th birthday; the day before, R3 v2
// applies and the short gap is P4's. Either way the trace names the birth date and the band's rule (ADR 0011, check 3).
test.each([
  { day: 'on', dob: '2012-03-01', status: 'counts', rules: [{ id: 'R4', version: 1 }] },
  {
    day: 'the day before',
    dob: '2012-03-02',
    status: 'needs_review',
    rules: [
      { id: 'P4', version: 1 },
      { id: 'R3', version: 2 },
    ],
  },
])('a varicella dose 2 $day the 13th birthday cites its band and the birth date', ({ dob, status, rules }) => {
  const assessment = assess([varivax('S1-L1', '2025-02-01'), varivax('S1-L2', '2025-03-01')], { dob, visit: '2025-12-31' }, [], [], CURRENT);
  const second = assessment.kind === 'assessed' ? assessment.verdicts.find((verdict) => verdict.line === 'S1-L2') : undefined;
  expect(second).toMatchObject({ status, because: { rules, child: ['dob'] } });
});

// P2 v2 extends the 4-day grace to R4, so a gap of 24-27 days at 13-17 is needs_review naming P2.
test.each(['2025-03-07', '2025-03-10'])('a varicella dose 2 at 15 on %s, 24 or 27 days after dose 1, is needs_review split by P2', (second) => {
  const child: Child = { dob: '2010-01-15', visit: '2025-12-31' };
  expect(lastShape([varivax('S1-L1', '2025-02-11'), varivax('S1-L2', second)], child)).toEqual([
    {
      splitBy: ['rule:P2'],
      alternatives: [
        ['rule:P2', 'in force', ['counts']],
        ['rule:P2', 'out of force', ['does_not_count']],
      ],
    },
  ]);
});

const unmapped = (line: LineId, ...readings: [IsoDate, ...IsoDate[]]): Entry => ({
  line,
  readings,
  status: 'unsupported',
  policy: { id: 'unknown-product', version: 1 },
});

// Spec 003 check 6: an unsupported entry's content is a dimension over the table's antigen sets plus "none", so a dose
// it could change is needs_review naming it. Here L2, if it was an MMR dose, completes the series before L3; if it was
// varicella, L3 is 11 days after it (P1); if it was no dose, L3 is dose 2.
test('a dose an unsupported entry could change is needs_review split by its product dimension', () => {
  const entries = [mmr('S1-L1', '2025-01-02'), unmapped('S1-L2', '2025-02-20'), mmr('S1-L3', '2025-03-03')];
  const assessment = assess(entries, CHILD, [], [], CURRENT);
  const third = assessment.kind === 'assessed' ? assessment.verdicts.find((verdict) => verdict.line === 'S1-L3')! : undefined;
  expect(
    third?.status === 'needs_review' &&
      third.alternatives.filter(({ dimension }) => dimension === 'product:S1-L2').map(({ reading, outcomes }) => [reading, outcomes]),
  ).toEqual([
    ['measles+mumps+rubella', ['extraneous']],
    ['varicella', ['counts', 'does_not_count']],
    ['none', ['counts']],
  ]);
  expect(assessment.kind === 'assessed' && assessment.verdicts.map((verdict) => verdict.line)).not.toContain('S1-L2');
});

// QUESTIONS.md, unmapped entries: three readings per entry keep ordinary booklets under the 4,096-world cap.
test('three unsupported entries and one ambiguous date are assessed, not too_many_worlds', () => {
  const entries = [
    mmr('S1-L1', '2025-02-11'),
    unmapped('S1-L2', '2025-03-01'),
    unmapped('S1-L3', '2025-03-15'),
    unmapped('S1-L4', '2025-04-01'),
    mmr('S1-L5', '2025-03-04', '2025-04-03'),
  ];
  expect(assess(entries, CHILD, [], [], CURRENT).kind).toBe('assessed');
});

// ADR 0002: each world orders its own doses, so an order that depends on a reading is judged in both orders.
test('a dose order that depends on how a date is read is judged in each order', () => {
  // 03/04/2025 is 4 March (before 20 March) or 3 April (after it); the later dose is under 24 days either way.
  const assessment = assess([mmr('S1-L1', '2025-03-04', '2025-04-03'), mmr('S1-L2', '2025-03-20')], CHILD, [], [], CURRENT);
  expect(assessment.kind === 'assessed' && assessment.verdicts.map((verdict) => 'splitBy' in verdict && verdict.splitBy)).toEqual(
    Array(6).fill(['date:S1-L1']),
  );
});

// ADR 0002: above 4,096 worlds the whole case escalates, naming the line of every ambiguous fact.
// ADR 0002: the escalation names every line that contributed a dimension, so five unsupported entries (3^5 contents
// times the rule worlds) are named, not an empty list.
test('five unsupported entries are too many worlds, naming each of them', () => {
  const entries = [
    mmr('S1-L1', '2025-02-11'),
    ...['2025-03-01', '2025-03-15', '2025-04-01', '2025-04-15', '2025-05-01'].map((date, index) => unmapped(`S1-L${index + 2}`, date)),
  ];
  expect(assess(entries, CHILD, [], [], CURRENT)).toMatchObject({
    kind: 'escalated',
    reason: 'too_many_worlds',
    lines: ['S1-L2', 'S1-L3', 'S1-L4', 'S1-L5', 'S1-L6'],
  });
});

test('thirteen ambiguous dates are too many worlds', () => {
  const entries = Array.from({ length: 13 }, (_, index) => mmr(`S1-L${index + 1}`, '2025-03-04', '2025-04-03'));
  expect(assess(entries, CHILD, [], [], CURRENT)).toMatchObject({ kind: 'escalated', reason: 'too_many_worlds', lines: entries.map((entry) => entry.line) });
});

// Spec 003 decision 3: a reading the child's dates rule out escalates, so an ambiguity is never resolved by dropping a reading.
test('a reading before the birth or after the visit escalates the case with its line', () => {
  const child: Child = { dob: '2024-03-10', visit: '2025-03-31' };
  expect(assess([mmr('S1-L3', '2024-03-09'), mmr('S1-L4', '2025-03-04')], child, [], [], CURRENT)).toMatchObject({
    kind: 'escalated',
    reason: 'outside_child_dates',
    lines: ['S1-L3'],
  });
  expect(assess([mmr('S1-L3', '2025-02-11'), mmr('S1-L4', '2025-03-04', '2025-04-03')], child, [], [], CURRENT)).toMatchObject({
    kind: 'escalated',
    reason: 'outside_child_dates',
    lines: ['S1-L4'],
  });
  expect(assess([mmr('S1-L3', '2024-03-10'), mmr('S1-L4', '2025-03-31')], child, [], [], CURRENT).kind).toBe('assessed');
});

// The NCIS covers birth to age 17 (QUESTIONS.md, ages over 17); the 18th birthday uses the CDSi calendar.
test('a visit on or after the 18th birthday escalates the case', () => {
  const entries = [mmr('S1-L3', '2025-02-11'), mmr('S1-L4', '2025-04-03')];
  expect(assess(entries, { dob: '2007-04-03', visit: '2025-04-03' }, [], [], CURRENT)).toMatchObject({
    kind: 'escalated',
    reason: 'outside_ncis_ages',
    lines: ['S1-L3', 'S1-L4'],
  });
  expect(assess(entries, { dob: '2007-04-04', visit: '2025-04-03' }, [], [], CURRENT).kind).toBe('assessed');
});

// Regressions at both ends of the accepted date range (PR 1 review finding 2).
test('the 18th birthday is exact at both ends of the accepted date range', () => {
  const early = [mmr('S1-L3', '1901-02-11'), mmr('S1-L4', '1901-04-03')];
  expect(assess(early, { dob: '1900-01-01', visit: '1918-01-01' }, [], [], CURRENT).kind).toBe('escalated');
  expect(assess(early, { dob: '1900-01-01', visit: '1917-12-31' }, [], [], CURRENT).kind).toBe('assessed');
  const late = [mmr('S1-L3', '2099-02-11'), mmr('S1-L4', '2099-04-03')];
  expect(assess(late, { dob: '2081-12-31', visit: '2099-12-31' }, [], [], CURRENT).kind).toBe('escalated');
  expect(assess(late, { dob: '2081-12-31', visit: '2099-12-30' }, [], [], CURRENT).kind).toBe('assessed');
});
