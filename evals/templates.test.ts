import { expect, test } from 'vitest';
import { RULES } from '../src/knowledge/rules.ts';
import { PINNED, TEMPLATES } from './templates.ts';

/**
 * Spec 007 check 4: every calendar threshold a label can depend on, as whole days. Calendar periods are ranges over
 * every date of birth 1990-2035 under CDSi arithmetic (docs/ncis-extract.md F8: the day is held, and a day the month
 * lacks moves to the 1st of the next month), worked out once by hand-run enumeration, so this test needs no calendar.
 */
const AGES = [
  { threshold: '12 months (P3, R1, R7)', days: [365, 366] },
  { threshold: '15 months (R5)', days: [454, 458] },
  { threshold: '13 years (R3/R4 split, R5)', days: [4748, 4749] },
  { threshold: '18 years (outside_ncis_ages)', days: [6574, 6575] },
] as const;
const INTERVALS = [
  // P2's grace window, 24-27 days, lies inside the margin of 28 days, so the margin must not be narrowed.
  { threshold: '28 days (R2, R4, P1, P4 lower bound)', days: [28, 28] },
  { threshold: '3 months (R3, P4 upper bound)', days: [89, 92] },
] as const;
const MARGIN = 7;

const DAY = 86_400_000;
const shifted = (date: string, days: number) => new Date(Date.parse(`${date}T00:00:00Z`) + days * DAY).toISOString().slice(0, 10);
const between = (from: string, to: string) => (Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY;
const distance = (days: number, [low, high]: readonly [number, number]) => (days < low ? low - days : days > high ? days - high : 0);

/** The thresholds a placement comes within the margin of: its ages on each dose and on the visit, and every interval between doses. */
function tooClose(dob: string, visit: string, dates: readonly string[]): string[] {
  const ages = [...dates, visit].map((date) => between(dob, date));
  const intervals = dates.flatMap((date, n) => dates.slice(n + 1).map((later) => Math.abs(between(date, later))));
  const near = (values: number[], ranges: typeof AGES | typeof INTERVALS) =>
    ranges.flatMap(({ threshold, days }) => values.filter((value) => distance(value, days) < MARGIN).map((value) => `${value} days near ${threshold}`));
  return [...near(ages, AGES), ...near(intervals, INTERVALS)];
}

test.each(TEMPLATES.map((template) => [template.id, template] as const))('%s stays 7 days clear of every threshold in all 30 placements', (_, template) => {
  for (let day = 1; day <= 30; day++) {
    const visit = `2026-11-${String(day).padStart(2, '0')}`;
    const dob = shifted(visit, -template.visitAge);
    expect(
      tooClose(
        dob,
        visit,
        template.doses.map((dose) => shifted(dob, dose.age)),
      ),
      visit,
    ).toEqual([]);
  }
});

// Decision 1: labels are hand-written from the rules table. A settled label cites the approved rules that decide it; a
// needs_review label names the proposed rule it turns on.
test.each(TEMPLATES.map((template) => [template.id, template] as const))('%s labels every dose and plan, citing rules', (_, template) => {
  const labels = [...template.doses.map((dose) => dose.label), template.plans.mmr, template.plans.varicella];
  for (const label of labels) {
    expect(label.rules.length, JSON.stringify(label)).toBeGreaterThan(0);
    const statuses = label.rules.map((rule) => RULES[rule].status);
    expect(statuses, JSON.stringify(label)).toEqual(statuses.map(() => (label.status === 'needs_review' ? 'proposed' : 'approved')));
  }
});

test('about 12 templates, each with a distinct id', () => {
  expect(new Set(TEMPLATES.map((template) => template.id)).size).toBe(TEMPLATES.length);
  expect(TEMPLATES.length).toBeGreaterThanOrEqual(12);
});

// Task 5a: a pinned template has one placement, and its ambiguous dose two dates; each reading stays clear on its own.
test.each(PINNED.map((pinned) => [pinned.id, pinned] as const))('%s stays 7 days clear of every threshold under both readings', (_, pinned) => {
  const { dose, other } = pinned.ambiguous;
  for (const reading of [pinned.doses[dose]!.date, other]) {
    const dates = pinned.doses.map((entry, n) => (n === dose ? reading : entry.date));
    expect(tooClose(pinned.dob, pinned.visit, dates), reading).toEqual([]);
  }
});

test.each(PINNED.map((pinned) => [pinned.id, pinned] as const))('%s writes its ambiguous dose so it reads two ways, labelled by hand', (_, pinned) => {
  const { dose, other, readings, otherWithinChildDates } = pinned.ambiguous;
  const [year, month, day] = pinned.doses[dose]!.date.split('-');
  expect(other).toBe(`${year}-${day}-${month}`);
  expect(otherWithinChildDates).toBe(pinned.dob <= other && other <= pinned.visit);
  expect(pinned.visit >= '2026-11-01' && pinned.visit <= '2026-11-30').toBe(true);
  // The line settles when both readings agree, and is needs_review when they differ (ADR 0002).
  const [first, second] = readings;
  expect(pinned.doses[dose]!.label.status).toBe(first.status === second.status ? first.status : 'needs_review');
  // Every label here turns on approved rules alone, the date being the only open question.
  const labels = [...pinned.doses.map((entry) => entry.label), ...readings, pinned.plans.mmr, pinned.plans.varicella];
  for (const label of labels)
    expect(label.rules.length > 0 && label.rules.every((rule) => RULES[rule].status === 'approved'), JSON.stringify(label)).toBe(true);
});
