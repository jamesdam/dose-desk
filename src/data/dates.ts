import type { IsoDate } from '../types.ts';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

const NUMERIC = /\b(\d{2})\/(\d{2})\/(\d{4})\b/g;
const MONTH_NAME = new RegExp(`\\b(\\d{1,2}) (${MONTHS.join('|')}) (\\d{4})\\b`, 'g');
// Deliberately broader than the two parsed formats, so coverage notices dates the parser can't read.
const DATE_LIKE = /\d+(?:[/.-]\d+)+|\b\d{4}\b/g;

export type WrittenDate = { readonly written: string; readonly readings: readonly IsoDate[] };

function calendarDate(year: number, month: number, day: number): IsoDate | undefined {
  const date = new Date(Date.UTC(year, month - 1, day));
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) return undefined;
  return date.toISOString().slice(0, 10);
}

function readingsOf(candidates: readonly (IsoDate | undefined)[]): IsoDate[] {
  return [...new Set(candidates.filter((reading) => reading !== undefined))].sort();
}

/** Every date in a parsed format, with every valid reading of it: an ambiguous day/month order is never resolved here. */
export function writtenDates(text: string): WrittenDate[] {
  const numeric = [...text.matchAll(NUMERIC)].map((match) => {
    const [first, second, year] = [Number(match[1]), Number(match[2]), Number(match[3])];
    return { match, readings: readingsOf([calendarDate(year, second, first), calendarDate(year, first, second)]) };
  });
  const named = [...text.matchAll(MONTH_NAME)].map((match) => ({
    match,
    readings: readingsOf([calendarDate(Number(match[3]), MONTHS.indexOf(String(match[2])) + 1, Number(match[1]))]),
  }));
  return [...numeric, ...named].sort((a, b) => a.match.index - b.match.index).map(({ match, readings }) => ({ written: match[0], readings }));
}

export function dateLikeMatches(text: string): string[] {
  return text.match(DATE_LIKE) ?? [];
}
