import { expect, test } from 'vitest';
import { assess } from '../../src/decide/assess.ts';
import type { Entry, IsoDate, LineId } from '../../src/types.ts';

const mmr = (line: LineId, ...readings: [IsoDate, ...IsoDate[]]): Entry => ({
  line,
  product: { id: 'Priorix', version: 1 },
  antigens: ['measles', 'mumps', 'rubella'],
  readings,
});
const R2 = { id: 'R2', version: 1 };
const statusesOf = (entries: Entry[]) => {
  const assessment = assess(entries);
  return assessment.kind === 'assessed' ? assessment.verdicts.map((verdict) => verdict.status) : assessment;
};

// R2, NCIS p3 Q5: catch-up MMR is a "2-dose series at least 4 weeks apart".
test('R2: a second MMR dose 27 days after the first does not count; 28 and 51 days count', () => {
  expect(statusesOf([mmr('S1-L1', '2025-02-11'), mmr('S1-L2', '2025-03-10')])).toEqual(Array(3).fill('does_not_count'));
  expect(statusesOf([mmr('S1-L1', '2025-02-11'), mmr('S1-L2', '2025-03-11')])).toEqual(Array(3).fill('counts'));
  expect(statusesOf([mmr('S1-L1', '2025-02-11'), mmr('S1-L2', '2025-04-03')])).toEqual(Array(3).fill('counts'));
});

test('the earliest dose is a dated baseline with no verdict; each antigen is judged on its own', () => {
  expect(assess([mmr('S1-L3', '2025-02-11'), mmr('S1-L4', '2025-04-03')])).toEqual({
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
  const assessment = assess([mmr('S1-L3', '2025-02-11'), mmr('S1-L4', '2025-03-04', '2025-04-03')]);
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
  expect(assess([mmr('S1-L1', '2025-02-11'), mmr('S1-L2', '2025-02-20'), mmr('S1-L3', '2025-03-12')])).toEqual({
    kind: 'escalated',
    reason: 'series_unsupported',
    lines: ['S1-L1', 'S1-L2', 'S1-L3'],
  });
});

test('two entries on the same date, in any reading, settle no verdict', () => {
  expect(assess([mmr('S1-L1', '2025-03-04'), mmr('S1-L2', '2025-03-04')])).toEqual({
    kind: 'escalated',
    reason: 'series_unsupported',
    lines: ['S1-L1', 'S1-L2'],
  });
  expect(assess([mmr('S1-L1', '2025-03-04'), mmr('S1-L2', '2025-03-04', '2025-04-03')])).toEqual({
    kind: 'escalated',
    reason: 'series_unsupported',
    lines: ['S1-L1', 'S1-L2'],
  });
});

test('a dose order that depends on how a date is read escalates instead of picking one', () => {
  // 03/04/2025 is 4 March (before 20 Mar 2025) or 3 April (after it).
  expect(assess([mmr('S1-L1', '2025-03-04', '2025-04-03'), mmr('S1-L2', '2025-03-20')])).toEqual({
    kind: 'escalated',
    reason: 'order_ambiguous',
    lines: ['S1-L1', 'S1-L2'],
  });
});

test("a settled verdict over an ambiguous earlier dose lists that dose's readings and their intervals", () => {
  const assessment = assess([mmr('S1-L1', '2025-03-04', '2025-04-03'), mmr('S1-L2', '2025-06-20')]);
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
  expect(assess(entries)).toEqual({ kind: 'escalated', reason: 'too_many_worlds', lines: entries.map((entry) => entry.line) });
});
