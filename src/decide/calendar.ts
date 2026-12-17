import type { IsoDate } from '../types.ts';

export type Unit = 'years' | 'months' | 'days';

/** A UTC date whose year stays literal: `Date.UTC` would read years 0-99 as 1900-1999. Month and day may overflow. */
function utcDate(year: number, monthIndex: number, day: number): Date {
  const date = new Date(0);
  date.setUTCFullYear(year, monthIndex, day);
  return date;
}

/**
 * CDSi calendar arithmetic (docs/ncis-extract.md F8). Years and months hold the day, and a day the month lacks moves to
 * the 1st of the next month. One unit per call: table 3-6 doesn't say when a mixed period normalises, so a caller
 * chains calls in CALCDT-6's order (years, months, days) and each call normalises.
 */
export function addPeriod(date: IsoDate, amount: number, unit: Unit): IsoDate {
  const [year, month, day] = date.split('-').map(Number) as [number, number, number];
  if (unit === 'days')
    return utcDate(year, month - 1, day + amount)
      .toISOString()
      .slice(0, 10);
  const monthIndex = year * 12 + month - 1 + (unit === 'years' ? amount * 12 : amount);
  const [targetYear, targetMonth] = [Math.floor(monthIndex / 12), monthIndex % 12];
  const daysInMonth = utcDate(targetYear, targetMonth + 1, 0).getUTCDate();
  return (day <= daysInMonth ? utcDate(targetYear, targetMonth, day) : utcDate(targetYear, targetMonth + 1, 1)).toISOString().slice(0, 10);
}
