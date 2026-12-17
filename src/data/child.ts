import { readFile } from 'node:fs/promises';
import type { Child, IsoDate } from '../types.ts';

// A plausible range for a child's dates keeps years four-digit, so ages and ISO string comparisons stay exact.
const [EARLIEST, LATEST] = ['1900-01-01', '2099-12-31'];

// An impossible month or day parses as an invalid date, and a day the month lacks rolls over: both are rejected here.
const isRealDate = (date: Date, value: string) => !Number.isNaN(date.getTime()) && date.toISOString().startsWith(value);

export const isCalendarDate = (value: unknown): value is IsoDate =>
  typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) && value >= EARLIEST && value <= LATEST && isRealDate(new Date(`${value}T00:00:00Z`), value);

/** Boundary check on a case's synthetic child.json (spec 003, decision 3): read by code only, never sent to the model. */
export async function readChild(path: string): Promise<Child> {
  const text = await readFile(path, 'utf8');
  let child: unknown;
  try {
    child = JSON.parse(text);
  } catch {
    throw new Error(`${path} is not JSON; child.json must hold { "dob": "YYYY-MM-DD", "visit": "YYYY-MM-DD" }`);
  }
  const { dob, visit } = (child ?? {}) as Record<string, unknown>;
  if (!isCalendarDate(dob) || !isCalendarDate(visit))
    throw new Error(`${path}: child.json must hold real dates from ${EARLIEST} to ${LATEST} { "dob": "YYYY-MM-DD", "visit": "YYYY-MM-DD" }`);
  if (dob > visit) throw new Error(`${path}: child.json has a dob after the visit`);
  return { dob, visit };
}
