import { expect, test } from 'vitest';
import { assess } from '../../src/decide/assess.ts';
import type { Child, Entry, IsoDate, LineId } from '../../src/types.ts';

const mmr = (line: LineId, ...readings: [IsoDate, ...IsoDate[]]): Entry => ({
  line,
  product: { id: 'Priorix', version: 1 },
  antigens: ['measles', 'mumps', 'rubella'],
  readings,
});
const R2 = { id: 'R2', version: 1 };
const CHILD: Child = { dob: '2023-06-15', visit: '2025-12-31' };
const statusesOf = (entries: Entry[]) => {
  const assessment = assess(entries, CHILD);
  return assessment.kind === 'assessed' ? assessment.verdicts.map((verdict) => verdict.status) : assessment;
};

// R2, NCIS p3 Q5: catch-up MMR is a "2-dose series at least 4 weeks apart".
test('R2: a second MMR dose 27 days after the first does not count; 28 and 51 days count', () => {
  expect(statusesOf([mmr('S1-L1', '2025-02-11'), mmr('S1-L2', '2025-03-10')])).toEqual(Array(3).fill('does_not_count'));
  expect(statusesOf([mmr('S1-L1', '2025-02-11'), mmr('S1-L2', '2025-03-11')])).toEqual(Array(3).fill('counts'));
  expect(statusesOf([mmr('S1-L1', '2025-02-11'), mmr('S1-L2', '2025-04-03')])).toEqual(Array(3).fill('counts'));
});

test('the earliest dose is a dated baseline with no verdict; each antigen is judged on its own', () => {
  expect(assess([mmr('S1-L3', '2025-02-11'), mmr('S1-L4', '2025-04-03')], CHILD)).toEqual({
    kind: 'assessed',
    rulesEvaluated: [R2],
    entries: [mmr('S1-L3', '2025-02-11'), mmr('S1-L4', '2025-04-03')],
    verdicts: ['measles', 'mumps', 'rubella'].map((antigen) => ({
      line: 'S1-L4',
      antigen,
      previous: 'S1-L3',
      rule: R2,
      status: 'counts',
      readings: [{ line: 'S1-L4', date: '2025-04-03', intervalDays: 51, outcome: 'counts' }],
    })),
  });
});

test('readings that disagree give needs_review, with each reading and its R2 outcome', () => {
  const assessment = assess([mmr('S1-L3', '2025-02-11'), mmr('S1-L4', '2025-03-04', '2025-04-03')], CHILD);
  expect(assessment.kind === 'assessed' && assessment.verdicts[0]).toEqual({
    line: 'S1-L4',
    antigen: 'measles',
    previous: 'S1-L3',
    rule: R2,
    status: 'needs_review',
    splitBy: ['date:S1-L4'],
    readings: [
      { line: 'S1-L4', date: '2025-03-04', intervalDays: 21, outcome: 'does_not_count' },
      { line: 'S1-L4', date: '2025-04-03', intervalDays: 51, outcome: 'counts' },
    ],
  });
});

// Which earlier dose a later interval is measured from, and what same-day entries mean, are open (QUESTIONS.md; S2b).
test('an antigen with more than two entries settles no verdict', () => {
  expect(assess([mmr('S1-L1', '2025-02-11'), mmr('S1-L2', '2025-02-20'), mmr('S1-L3', '2025-03-12')], CHILD)).toEqual({
    kind: 'escalated',
    reason: 'series_unsupported',
    lines: ['S1-L1', 'S1-L2', 'S1-L3'],
  });
});

test('two entries on the same date, in any reading, settle no verdict', () => {
  expect(assess([mmr('S1-L1', '2025-03-04'), mmr('S1-L2', '2025-03-04')], CHILD)).toEqual({
    kind: 'escalated',
    reason: 'series_unsupported',
    lines: ['S1-L1', 'S1-L2'],
  });
  expect(assess([mmr('S1-L1', '2025-03-04'), mmr('S1-L2', '2025-03-04', '2025-04-03')], CHILD)).toEqual({
    kind: 'escalated',
    reason: 'series_unsupported',
    lines: ['S1-L1', 'S1-L2'],
  });
});

test('a dose order that depends on how a date is read escalates instead of picking one', () => {
  // 03/04/2025 is 4 March (before 20 Mar 2025) or 3 April (after it).
  expect(assess([mmr('S1-L1', '2025-03-04', '2025-04-03'), mmr('S1-L2', '2025-03-20')], CHILD)).toEqual({
    kind: 'escalated',
    reason: 'order_ambiguous',
    lines: ['S1-L1', 'S1-L2'],
  });
});

test("a settled verdict over an ambiguous earlier dose lists that dose's readings and their intervals", () => {
  const assessment = assess([mmr('S1-L1', '2025-03-04', '2025-04-03'), mmr('S1-L2', '2025-06-20')], CHILD);
  expect(assessment.kind === 'assessed' && assessment.verdicts[0]).toMatchObject({
    line: 'S1-L2',
    previous: 'S1-L1',
    status: 'counts',
    readings: [
      { line: 'S1-L1', date: '2025-03-04', intervalDays: 108, outcome: 'counts' },
      { line: 'S1-L1', date: '2025-04-03', intervalDays: 78, outcome: 'counts' },
    ],
  });
});

// ADR 0002: above 4,096 worlds the whole case escalates, naming the line of every ambiguous fact.
test('thirteen ambiguous dates are too many worlds', () => {
  const entries = Array.from({ length: 13 }, (_, index) => mmr(`S1-L${index + 1}`, '2025-03-04', '2025-04-03'));
  expect(assess(entries, CHILD)).toEqual({ kind: 'escalated', reason: 'too_many_worlds', lines: entries.map((entry) => entry.line) });
});

// Spec 003 decision 3: a reading the child's dates rule out escalates, so an ambiguity is never resolved by dropping a reading.
test('a reading before the birth or after the visit escalates the case with its line', () => {
  const child: Child = { dob: '2024-03-10', visit: '2025-03-31' };
  expect(assess([mmr('S1-L3', '2024-03-09'), mmr('S1-L4', '2025-03-04')], child)).toEqual({
    kind: 'escalated',
    reason: 'outside_child_dates',
    lines: ['S1-L3'],
  });
  expect(assess([mmr('S1-L3', '2025-02-11'), mmr('S1-L4', '2025-03-04', '2025-04-03')], child)).toEqual({
    kind: 'escalated',
    reason: 'outside_child_dates',
    lines: ['S1-L4'],
  });
  expect(assess([mmr('S1-L3', '2024-03-10'), mmr('S1-L4', '2025-03-31')], child).kind).toBe('assessed');
});

// The NCIS covers birth to age 17 (QUESTIONS.md, ages over 17); the 18th birthday uses the CDSi calendar.
test('a visit on or after the 18th birthday escalates the case', () => {
  const entries = [mmr('S1-L3', '2025-02-11'), mmr('S1-L4', '2025-04-03')];
  expect(assess(entries, { dob: '2007-04-03', visit: '2025-04-03' })).toEqual({ kind: 'escalated', reason: 'outside_ncis_ages', lines: ['S1-L3', 'S1-L4'] });
  expect(assess(entries, { dob: '2007-04-04', visit: '2025-04-03' }).kind).toBe('assessed');
});

// Regressions at both ends of the accepted date range (PR 1 review finding 2).
test('the 18th birthday is exact at both ends of the accepted date range', () => {
  const early = [mmr('S1-L3', '1901-02-11'), mmr('S1-L4', '1901-04-03')];
  expect(assess(early, { dob: '1900-01-01', visit: '1918-01-01' }).kind).toBe('escalated');
  expect(assess(early, { dob: '1900-01-01', visit: '1917-12-31' }).kind).toBe('assessed');
  const late = [mmr('S1-L3', '2099-02-11'), mmr('S1-L4', '2099-04-03')];
  expect(assess(late, { dob: '2081-12-31', visit: '2099-12-31' }).kind).toBe('escalated');
  expect(assess(late, { dob: '2081-12-31', visit: '2099-12-30' }).kind).toBe('assessed');
});
