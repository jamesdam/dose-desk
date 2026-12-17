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
      readings: ['2025-04-03'],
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
      { date: '2025-03-04', intervalDays: 21, outcome: 'does_not_count' },
      { date: '2025-04-03', intervalDays: 51, outcome: 'counts' },
    ],
  });
});
