import fc from 'fast-check';
import { expect, test } from 'vitest';
import { addPeriod } from '../../src/decide/calendar.ts';
import { assess } from '../../src/decide/assess.ts';
import type { Assessment, Child, Entry, IsoDate, LineId } from '../../src/types.ts';

const CHILD: Child = { dob: '2020-01-15', visit: '2034-12-31' };

// Histories near every threshold the MMR rules use: first doses within 5 days of 6 months, 12 months and 13 years;
// gaps of 0 (same day), near P2's 24 days and R2's 28 days, or long; up to 3 ambiguous dates; any travel input.
const firstDose = fc
  .tuple(fc.constantFrom<[number, 'months' | 'years']>([6, 'months'], [12, 'months'], [13, 'years'], [2, 'years']), fc.integer({ min: -5, max: 5 }))
  .map(([[amount, unit], days]) => addPeriod(addPeriod(CHILD.dob, amount, unit), days, 'days'));
const gap = fc.oneof(fc.constant(0), fc.integer({ min: 19, max: 33 }), fc.constant(120));
const otherReading = fc.option(
  fc.integer({ min: -40, max: 40 }).filter((days) => days !== 0),
  { nil: undefined, freq: 2 },
);

const history = fc
  .tuple(firstDose, fc.array(fc.tuple(gap, otherReading), { minLength: 0, maxLength: 3 }), otherReading, fc.array(fc.boolean(), { minLength: 4, maxLength: 4 }))
  .map(([first, later, firstOther, travel]) => {
    const dated = [{ date: first, other: firstOther }];
    for (const [days, other] of later) dated.push({ date: addPeriod(dated.at(-1)!.date, days, 'days'), other });
    const ambiguousLeft = { count: 0 };
    const entries = dated.map(({ date, other }, index): Entry => {
      const second = other !== undefined && ambiguousLeft.count++ < 3 ? addPeriod(date, other, 'days') : undefined;
      return {
        line: `S1-L${index + 1}`,
        product: { id: 'Priorix', version: 1 },
        antigens: ['measles', 'mumps', 'rubella'],
        readings: second === undefined ? [date] : ([date, second].sort() as [IsoDate, IsoDate]),
      };
    });
    return { entries, travel: entries.filter((_, index) => travel[index]).map((entry) => entry.line) };
  });

const statuses = (assessment: Assessment) =>
  assessment.kind === 'assessed' ? new Map(assessment.verdicts.map((verdict) => [`${verdict.line} ${verdict.antigen}`, verdict.status])) : assessment;
const pinned = (entries: readonly Entry[], line: LineId, reading: IsoDate) =>
  entries.map((entry): Entry => (entry.line === line ? { ...entry, readings: [reading] } : entry));

// Invariant 3: never guess. A settled verdict holds whichever reading of an ambiguous date is true; a split verdict
// names what splits it; and once every date is pinned, no date splits anything.
test('settled verdicts hold under every pinned reading, and only split verdicts name a split', () => {
  fc.assert(
    fc.property(history, ({ entries, travel }) => {
      const assessment = assess(entries, CHILD, travel);
      expect(assessment.kind).toBe('assessed');
      if (assessment.kind !== 'assessed') return;
      for (const verdict of assessment.verdicts) expect(verdict.status === 'needs_review').toBe('splitBy' in verdict && verdict.splitBy.length > 0);

      const settled = assessment.verdicts.filter((verdict) => verdict.status !== 'needs_review');
      for (const entry of entries.filter((candidate) => candidate.readings.length > 1))
        for (const reading of entry.readings) {
          const after = statuses(assess(pinned(entries, entry.line, reading), CHILD, travel));
          for (const verdict of settled) expect(after instanceof Map && after.get(`${verdict.line} ${verdict.antigen}`)).toBe(verdict.status);
        }

      const allPinned = entries.map((entry): Entry => ({ ...entry, readings: [entry.readings[0]] }));
      const final = assess(allPinned, CHILD, travel);
      if (final.kind === 'assessed')
        for (const verdict of final.verdicts) expect('splitBy' in verdict ? verdict.splitBy.filter((id) => id.startsWith('date:')) : []).toEqual([]);
    }),
  );
});
