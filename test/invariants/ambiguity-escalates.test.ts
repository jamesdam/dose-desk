import { expect, test } from 'vitest';
import { assess } from '../../src/decide/assess.ts';
import type { Child, Entry, IsoDate, LineId } from '../../src/types.ts';

const CHILD: Child = { dob: '2023-06-15', visit: '2025-12-31' };

// Invariant 3: never guess. Every reading is evaluated; only a split verdict needs review.
const mmr = (line: LineId, ...readings: [IsoDate, ...IsoDate[]]): Entry => ({
  line,
  product: { id: 'Priorix', version: 1 },
  antigens: ['measles', 'mumps', 'rubella'],
  readings,
});

test('an ambiguous date whose readings agree settles, keeping both readings and no split', () => {
  // 04/05/2025: 4 May (82 days) or 5 April (53 days) after 11 Feb; both meet R2.
  const assessment = assess([mmr('S1-L3', '2025-02-11'), mmr('S1-L4', '2025-04-05', '2025-05-04')], CHILD);
  expect(assessment.kind === 'assessed' && assessment.verdicts[0]).toEqual({
    line: 'S1-L4',
    antigen: 'measles',
    previous: 'S1-L3',
    rule: { id: 'R2', version: 1 },
    status: 'counts',
    readings: [
      { line: 'S1-L4', date: '2025-04-05', intervalDays: 53, outcome: 'counts' },
      { line: 'S1-L4', date: '2025-05-04', intervalDays: 82, outcome: 'counts' },
    ],
  });
});

test('a split verdict needs review and names the date that splits it', () => {
  const assessment = assess([mmr('S1-L3', '2025-02-11'), mmr('S1-L4', '2025-03-04', '2025-04-03')], CHILD);
  expect(assessment.kind === 'assessed' && assessment.verdicts.map((verdict) => [verdict.status, 'splitBy' in verdict && verdict.splitBy])).toEqual(
    Array(3).fill(['needs_review', ['date:S1-L4']]),
  );
});

test('more than one ambiguous date escalates the case in S1', () => {
  expect(assess([mmr('S1-L3', '2025-02-11', '2025-11-02'), mmr('S1-L4', '2025-03-04', '2025-04-03')], CHILD)).toEqual({
    kind: 'escalated',
    reason: 'too_many_ambiguous',
    lines: ['S1-L3', 'S1-L4'],
  });
});
