import type { IsoDate } from '../types.ts';

const DAY_MS = 86_400_000;

export type Unit = 'years' | 'months' | 'days';

/**
 * CDSi calendar arithmetic (docs/ncis-extract.md F8). Years and months hold the day, and a day the month lacks moves to
 * the 1st of the next month. One unit per call: table 3-6 doesn't say when a mixed period normalises, so a caller
 * chains calls in CALCDT-6's order (years, months, days) and each call normalises.
 */
export function addPeriod(date: IsoDate, amount: number, unit: Unit): IsoDate {
  const [year, month, day] = date.split('-').map(Number) as [number, number, number];
  if (unit === 'days') return new Date(Date.UTC(year, month - 1, day) + amount * DAY_MS).toISOString().slice(0, 10);
  const monthIndex = year * 12 + month - 1 + (unit === 'years' ? amount * 12 : amount);
  const [targetYear, targetMonth] = [Math.floor(monthIndex / 12), monthIndex % 12];
  const daysInMonth = new Date(Date.UTC(targetYear, targetMonth + 1, 0)).getUTCDate();
  const moved = day <= daysInMonth ? Date.UTC(targetYear, targetMonth, day) : Date.UTC(targetYear, targetMonth + 1, 1);
  return new Date(moved).toISOString().slice(0, 10);
}
