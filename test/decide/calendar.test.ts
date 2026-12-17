import { expect, test } from 'vitest';
import { addPeriod, type Period } from '../../src/decide/calendar.ts';

// CDSi Logic Specification v4.6, table 3-6 (docs/ncis-extract.md F8), adopted for month-ends on 2026-12-17 (QUESTIONS.md).
test.each<[string, Period, string, string]>([
  ['2000-01-01', { years: 3 }, '2003-01-01', 'CALCDT-1: years hold month and day'],
  ['2000-11-01', { months: 6 }, '2001-05-01', 'CALCDT-2: months roll into the next year'],
  ['2000-02-01', { days: 35 }, '2000-03-07', 'CALCDT-3: days, leap year'],
  ['2000-01-15', { days: -4 }, '2000-01-11', 'CALCDT-4: subtracting days'],
  ['2000-03-31', { months: 6 }, '2000-10-01', 'CALCDT-5: 31 September moves to 1 October'],
  ['2000-01-31', { months: 1 }, '2000-03-01', 'CALCDT-5: 31 February moves to 1 March'],
  ['2024-02-29', { years: 1 }, '2025-03-01', 'CALCDT-5: 29 February in a common year moves to 1 March'],
  ['2000-01-31', { months: 6, days: -4 }, '2000-07-27', 'CALCDT-6: months first, then days'],
])('%s + %o = %s (%s)', (date, period, expected) => {
  expect(addPeriod(date, period)).toBe(expected);
});
