import { expect, test } from 'vitest';
import { assess } from '../../src/decide/assess.ts';
import type { Child, Entry, IsoDate, LineId } from '../../src/types.ts';
import { CURRENT } from '../knowledge/current.ts';

const CHILD: Child = { dob: '2023-06-15', visit: '2025-12-31' };

// Invariant 3: never guess. Every reading is evaluated; only a split verdict needs review.
const mmr = (line: LineId, ...readings: [IsoDate, ...IsoDate[]]): Entry => ({
  line,
  product: { id: 'Priorix', version: 1 },
  alias: { id: 'alias:Priorix', version: 1 },
  antigens: ['measles', 'mumps', 'rubella'],
  readings,
});

test('an ambiguous date whose readings agree settles, with no split, and the trace names the date it evaluated', () => {
  // 04/05/2025: 4 May (82 days) or 5 April (53 days) after 11 Feb; both meet R2.
  const assessment = assess([mmr('S1-L3', '2025-02-11'), mmr('S1-L4', '2025-04-05', '2025-05-04')], CHILD, [], [], CURRENT);
  expect(assessment.kind === 'assessed' && assessment.verdicts.find((verdict) => verdict.line === 'S1-L4')).toEqual({
    line: 'S1-L4',
    antigen: 'measles',
    because: {
      rules: [{ id: 'R2', version: 1 }],
      lines: ['S1-L3', 'S1-L4'],
      product: { id: 'Priorix', version: 1 },
      alias: { id: 'alias:Priorix', version: 1 },
      dimensions: ['date:S1-L4'],
    },
    status: 'counts',
  });
});

test('a split verdict needs review and names the date that splits it', () => {
  const assessment = assess([mmr('S1-L3', '2025-02-11'), mmr('S1-L4', '2025-03-04', '2025-04-03')], CHILD, [], [], CURRENT);
  const second = assessment.kind === 'assessed' ? assessment.verdicts.filter((verdict) => verdict.line === 'S1-L4') : [];
  expect(second.map((verdict) => [verdict.status, 'splitBy' in verdict && verdict.splitBy])).toEqual(Array(3).fill(['needs_review', ['date:S1-L4']]));
});

// Spec 003 check 2: several ambiguous dates are judged together, in every world, and each split names its own dates.
test('two ambiguous dates are judged in every world, and only the verdict they change is split', () => {
  // 02/11/2025 is 11 February or 2 November; 03/04/2025 is 4 March or 3 April.
  const assessment = assess([mmr('S1-L3', '2025-02-11', '2025-11-02'), mmr('S1-L4', '2025-03-04', '2025-04-03')], CHILD, [], [], CURRENT);
  expect(
    assessment.kind === 'assessed' && assessment.verdicts.map((verdict) => [verdict.line, verdict.status, 'splitBy' in verdict && verdict.splitBy]),
  ).toEqual([...Array(3).fill(['S1-L3', 'counts', false]), ...Array(3).fill(['S1-L4', 'needs_review', ['date:S1-L3', 'date:S1-L4']])]);
});
