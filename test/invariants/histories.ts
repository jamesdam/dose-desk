import fc from 'fast-check';
import { addPeriod } from '../../src/decide/calendar.ts';
import type { Child, Entry, IsoDate } from '../../src/types.ts';

/** MMR histories for the invariant properties. */
export const CHILD: Child = { dob: '2020-01-15', visit: '2034-12-31' };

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

export const history = fc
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
        alias: { id: 'alias:Priorix', version: 1 },
        antigens: ['measles', 'mumps', 'rubella'],
        readings: second === undefined ? [date] : ([date, second].sort() as [IsoDate, IsoDate]),
      };
    });
    return { entries, travel: entries.filter((_, index) => travel[index]).map((entry) => entry.line) };
  });
