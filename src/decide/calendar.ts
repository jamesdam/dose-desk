import type { IsoDate } from '../types.ts';

const DAY_MS = 86_400_000;

export type Period = { readonly years?: number; readonly months?: number; readonly days?: number };

/**
 * CDSi calendar arithmetic (docs/ncis-extract.md F8): years and months first, holding the day; a day the month lacks
 * moves to the 1st of the next month; then days.
 */
export function addPeriod(date: IsoDate, { years = 0, months = 0, days = 0 }: Period): IsoDate {
  const [year, month, day] = date.split('-').map(Number) as [number, number, number];
  const monthIndex = year * 12 + month - 1 + years * 12 + months;
  const [targetYear, targetMonth] = [Math.floor(monthIndex / 12), monthIndex % 12];
  const daysInMonth = new Date(Date.UTC(targetYear, targetMonth + 1, 0)).getUTCDate();
  const moved = day <= daysInMonth ? Date.UTC(targetYear, targetMonth, day) : Date.UTC(targetYear, targetMonth + 1, 1);
  return new Date(moved + days * DAY_MS).toISOString().slice(0, 10);
}
