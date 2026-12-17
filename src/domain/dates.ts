import type { IsoDate } from './types.js';

// All date maths is done on calendar dates via UTC, so time zones can't shift a day.

export function isValidDate(y: number, m: number, d: number): boolean {
  if (!Number.isInteger(y) || !Number.isInteger(m) || !Number.isInteger(d)) return false;
  if (y < 1900 || y > 2100 || m < 1 || m > 12 || d < 1) return false;
  return d <= daysInMonth(y, m);
}

function daysInMonth(y: number, m: number): number {
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}

export function toIso(y: number, m: number, d: number): IsoDate {
  return `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

export function parts(date: IsoDate): [number, number, number] {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  if (!m) throw new Error(`Not an ISO date: ${date}`);
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  if (!isValidDate(y, mo, d)) throw new Error(`Invalid date: ${date}`);
  return [y, mo, d];
}

function toDayNumber(date: IsoDate): number {
  const [y, m, d] = parts(date);
  return Date.UTC(y, m - 1, d) / 86_400_000;
}

function fromDayNumber(n: number): IsoDate {
  const dt = new Date(n * 86_400_000);
  return toIso(dt.getUTCFullYear(), dt.getUTCMonth() + 1, dt.getUTCDate());
}

export function addDays(date: IsoDate, days: number): IsoDate {
  return fromDayNumber(toDayNumber(date) + days);
}

/** Adds calendar months; a day that doesn't exist in the target month becomes its last day (31 Jan + 1 month = 28/29 Feb). */
export function addMonths(date: IsoDate, months: number): IsoDate {
  const [y, m, d] = parts(date);
  const total = y * 12 + (m - 1) + months;
  const ny = Math.floor(total / 12);
  const nm = (total % 12) + 1;
  return toIso(ny, nm, Math.min(d, daysInMonth(ny, nm)));
}

export function daysBetween(from: IsoDate, to: IsoDate): number {
  return toDayNumber(to) - toDayNumber(from);
}

export function maxDate(...dates: IsoDate[]): IsoDate {
  return dates.reduce((a, b) => (a >= b ? a : b));
}

/** Whole years of age on a given date. */
export function ageInYears(dob: IsoDate, on: IsoDate): number {
  const [by, bm, bd] = parts(dob);
  const [y, m, d] = parts(on);
  return y - by - (m < bm || (m === bm && d < bd) ? 1 : 0);
}

const MONTHS: Record<string, number> = {
  jan: 1,
  feb: 2,
  mar: 3,
  apr: 4,
  may: 5,
  jun: 6,
  jul: 7,
  aug: 8,
  sep: 9,
  sept: 9,
  oct: 10,
  nov: 11,
  dec: 12,
};

/**
 * Every valid reading of a written date. Never picks between readings:
 * "03/04/2025" returns both 3 April and 4 March. An empty array means the text
 * isn't a date we can read, which the caller must treat as needing review.
 *
 * Supported: 2025-04-03, 03/04/2025, 03.04.2025, 03-04-2025, 3 Apr 2025, Apr 3, 2025.
 * Two-digit years are rejected on purpose: the century is a guess.
 */
export function dateReadings(text: string): IsoDate[] {
  const s = text.trim();
  let m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(s);
  if (m) {
    const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
    return isValidDate(y, mo, d) ? [toIso(y, mo, d)] : [];
  }
  m = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/.exec(s);
  if (m) {
    const [a, b, y] = [Number(m[1]), Number(m[2]), Number(m[3])];
    const out = new Set<IsoDate>();
    if (isValidDate(y, b, a)) out.add(toIso(y, b, a)); // day/month
    if (isValidDate(y, a, b)) out.add(toIso(y, a, b)); // month/day
    return [...out].sort();
  }
  m = /^(\d{1,2})\s+([A-Za-z]{3,9})\.?,?\s+(\d{4})$/.exec(s);
  if (m) return named(Number(m[3]), m[2]!, Number(m[1]));
  m = /^([A-Za-z]{3,9})\.?\s+(\d{1,2}),?\s+(\d{4})$/.exec(s);
  if (m) return named(Number(m[3]), m[1]!, Number(m[2]));
  return [];
}

function named(y: number, monthName: string, d: number): IsoDate[] {
  const key = monthName.toLowerCase();
  const mo = MONTHS[key] ?? MONTHS[key.slice(0, 3)];
  if (!mo || !isValidDate(y, mo, d)) return [];
  // Reject non-month words that happen to start with a month prefix (e.g. "Mayday").
  const full = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'][mo - 1]!;
  if (!(key === full || full.startsWith(key))) return [];
  return [toIso(y, mo, d)];
}
