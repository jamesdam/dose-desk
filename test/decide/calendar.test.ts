import { expect, test } from 'vitest';
import { addPeriod, type Unit } from '../../src/decide/calendar.ts';

// CDSi Logic Specification v4.6, table 3-6 (docs/ncis-extract.md F8), adopted for month-ends on 2026-12-17 (QUESTIONS.md).
test.each<[string, number, Unit, string, string]>([
  ['2000-01-01', 3, 'years', '2003-01-01', 'CALCDT-1: years hold month and day'],
  ['2000-11-01', 6, 'months', '2001-05-01', 'CALCDT-2: months roll into the next year'],
  ['2000-02-01', 35, 'days', '2000-03-07', 'CALCDT-3: days, leap year'],
  ['2000-01-15', -4, 'days', '2000-01-11', 'CALCDT-4: subtracting days'],
  ['2000-03-31', 6, 'months', '2000-10-01', 'CALCDT-5: 31 September moves to 1 October'],
  ['2000-01-31', 1, 'months', '2000-03-01', 'CALCDT-5: 31 February moves to 1 March'],
  ['2024-02-29', 1, 'years', '2025-03-01', 'CALCDT-5: 29 February in a common year moves to 1 March'],
])('%s + %i %s = %s (%s)', (date, amount, unit, expected) => {
  expect(addPeriod(date, amount, unit)).toBe(expected);
});

// CALCDT-6: years, then months, then days. Table 3-6 doesn't say when a mixed period normalises a missing day,
// so each call adds one unit and normalises; a caller needing more units chains calls in that order.
test('a period of several units is added one unit at a time, normalising after each', () => {
  expect(addPeriod(addPeriod('2000-01-31', 6, 'months'), -4, 'days')).toBe('2000-07-27');
  expect(addPeriod(addPeriod('2024-02-29', 1, 'years'), 1, 'months')).toBe('2025-04-01');
});

// Years below 100 stay literal: a date constructor that reads them as 1900-1999 would move an age boundary by centuries.
test('years 0 to 99 are literal', () => {
  expect(addPeriod('0081-01-01', 18, 'years')).toBe('0099-01-01');
  expect(addPeriod('0099-12-31', 1, 'days')).toBe('0100-01-01');
  expect(addPeriod('0050-01-31', 1, 'months')).toBe('0050-03-01');
});
