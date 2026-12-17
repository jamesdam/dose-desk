import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { bookletLines } from '../../src/data/booklet.ts';
import { writtenDates } from '../../src/data/dates.ts';
import { POLICIES } from '../../src/knowledge/policies.ts';
import { RULES } from '../../src/knowledge/rules.ts';

const hard01 = bookletLines(readFileSync(new URL('../../data/cases/hard-01/booklet.txt', import.meta.url), 'utf8'));
const line4 = hard01[3]!;
const [date] = writtenDates(line4.text);
const split = { line: line4.id, written: date!.written, readings: [date!.readings[0]!, date!.readings[1]!] } as const;

test('conflicting-date v1 asks which reading of the split date is meant, worded by code', () => {
  const policy = POLICIES['conflicting-date'];
  expect(policy.key).toEqual({ id: 'conflicting-date', version: 1 });
  expect(policy.question(split)).toBe('Booklet line 4 reads 03/04/2025. Is it 4 March or 3 April? Is there another date on that page that shows the format?');
});

// "I don't know" is an answer, not a reading: the dose stays needs_review (SPEC.md, hard case).
test('conflicting-date v1 offers each reading and "I don\'t know", which stays needs_review', () => {
  expect(POLICIES['conflicting-date'].answers(split)).toEqual([
    { answer: 'reading', date: '2025-03-04' },
    { answer: 'reading', date: '2025-04-03' },
    { answer: "I don't know", status: 'needs_review' },
  ]);
});

test('unknown-product v1 is a record only: an unmapped product is unsupported', () => {
  const { key, trigger, source, effect } = POLICIES['unknown-product'];
  expect({ key, trigger, effect }).toEqual({ key: { id: 'unknown-product', version: 1 }, trigger: 'unmapped product', effect: 'unsupported' });
  expect(source).toMatch(/SPEC\.md/);
});

test('possible-same-dose v1 holds the window at the shortest gap a second dose can count, with its proposed source', () => {
  const { key, trigger, source, windowDays } = POLICIES['possible-same-dose'];
  expect({ key, trigger }).toEqual({ key: { id: 'possible-same-dose', version: 1 }, trigger: 'possible same dose' });
  expect(windowDays).toBe(RULES.R2.minIntervalDays);
  expect(windowDays).toBe(RULES.R4.minIntervalDays);
  expect(source).toMatch(/proposed/i);
  expect(source).toMatch(/QUESTIONS\.md/);
  // Code review of spec 008 PR C, finding 5: the source states the amended rule, found on any reading, held in a world.
  expect(source).toMatch(/any reading/);
  expect(source).toMatch(/only in a world whose dates/);
});
