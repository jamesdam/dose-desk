import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { bookletLines } from '../../src/data/booklet.ts';
import { possibleSameDose } from '../../src/decide/links.ts';
import { mayRecordDose, readEntry } from '../../src/decide/verify.ts';
import type { Entry, IsoDate } from '../../src/types.ts';

// Decision 1 of spec 008, the proposed policy possible-same-dose v1 (QUESTIONS.md, 2026-12-18).
const entriesOf = (...texts: string[]): Entry[] =>
  bookletLines(['Name: [REDACTED]', 'Immunisation record', ...texts].join('\n'))
    .slice(1)
    .filter((line) => mayRecordDose(line.text))
    .map((line) => readEntry(line)!);
/** An answered date keeps only the reading the nurse gave, as the walk does. */
const answered = (entry: Entry, date: IsoDate): Entry => ({ ...entry, readings: [date] });
const none = { duplicates: [], conflicts: [] };

test('a duplicate is two lines whose products share an antigen and whose dates share a reading', () => {
  expect(possibleSameDose(entriesOf('MMR Priorix 11 Feb 2025', 'MMR M-M-R II 11/02/2025'))).toEqual({ duplicates: [['S1-L3', 'S1-L4']], conflicts: [] });
  expect(possibleSameDose(entriesOf('MMR Priorix 11 Feb 2025', 'Varicella Varivax 11 Feb 2025'))).toEqual(none);
});

test('one shared antigen is enough for a duplicate, so a combined vaccine pairs with either', () => {
  const [mmr, varicella] = entriesOf('MMR Priorix 11 Feb 2025', 'Varicella Varivax 11 Feb 2025');
  // A hand-built entry holding all four antigens, standing in for a combined vaccine the knowledge tables don't map yet.
  const combined = { ...mmr!, line: 'S1-L5', antigens: ['measles', 'mumps', 'rubella', 'varicella'] } as const;
  expect(possibleSameDose([mmr!, varicella!, combined])).toEqual({
    duplicates: [
      ['S1-L3', 'S1-L5'],
      ['S1-L4', 'S1-L5'],
    ],
    conflicts: [],
  });
});

test('a conflict is one product on different dates under 28 days apart, written by different recorders', () => {
  const conflict = { duplicates: [], conflicts: [['S1-L3', 'S1-L4']] };
  expect(possibleSameDose(entriesOf('ROR Priorix 13 Oct 2026', 'ROR Priorix 27 Oct 2026 Lot IQ640Y (Klinik Melati)'))).toEqual(conflict);
  expect(possibleSameDose(entriesOf('MMR Priorix 13 Oct 2026 (North Clinic)', 'MMR Priorix 27 Oct 2026 (South Clinic)'))).toEqual(conflict);
  expect(possibleSameDose(entriesOf('MMR Priorix 13 Oct 2026', 'MMR Priorix 08 Nov 2026 (South Clinic)'))).toEqual(conflict);
});

test('no conflict at 28 days, across two products, or from one recorder: R2 keeps judging those', () => {
  expect(possibleSameDose(entriesOf('MMR Priorix 13 Oct 2026', 'MMR Priorix 10 Nov 2026 (South Clinic)'))).toEqual(none);
  expect(possibleSameDose(entriesOf('MMR Priorix 13 Oct 2026', 'MMR M-M-R II 27 Oct 2026 (South Clinic)'))).toEqual(none);
  expect(possibleSameDose(entriesOf('MMR Priorix 13 Oct 2026 (North Clinic)', 'MMR Priorix 27 Oct 2026 (North Clinic)'))).toEqual(none);
  // A same-brand second dose 15 days later at one clinic is an early dose, not a double record.
  expect(possibleSameDose(entriesOf('MMR Priorix 13 Oct 2026 Lot AB123C', 'MMR Priorix 28 Oct 2026 Lot DE456F'))).toEqual(none);
});

// Code review of PR A, finding 3: padding inside a stamp is not a second recorder, and an empty stamp is no stamp.
test('a 15-day one-recorder history stays one recorder whatever the stamp padding', () => {
  expect(possibleSameDose(entriesOf('MMR Priorix 11 Feb 2025 (Clinic A)', 'MMR Priorix 26 Feb 2025 ( Clinic A )'))).toEqual(none);
  expect(possibleSameDose(entriesOf('MMR Priorix 11 Feb 2025', 'MMR Priorix 26 Feb 2025 (  )'))).toEqual(none);
});

// Spec 008 PR C: the pair is possible when some pairing of readings is a conflict; the engine holds it only in the
// worlds whose dates make it one.
test('a conflict needs some pairing of readings under 28 days apart, and an answer narrows the readings first', () => {
  const [first, second] = entriesOf('MMR Priorix 11 Feb 2025', 'MMR Priorix 03/04/2025 (South Clinic)');
  // 4 March is 21 days after 11 February, 3 April is 51.
  expect(possibleSameDose([first!, second!])).toEqual({ duplicates: [], conflicts: [['S1-L3', 'S1-L4']] });
  expect(possibleSameDose([first!, answered(second!, '2025-03-04')])).toEqual({ duplicates: [], conflicts: [['S1-L3', 'S1-L4']] });
  expect(possibleSameDose([first!, answered(second!, '2025-04-03')])).toEqual(none);
});

test('hard-01 answered 4 March is one recorder, so it yields no pair and R2 judges it', () => {
  const [first, second] = entriesOf('MMR Priorix 11 Feb 2025', 'MMR Priorix 03/04/2025');
  expect(possibleSameDose([first!, answered(second!, '2025-03-04')])).toEqual(none);
});

test.each(['hard-01', 'routine-01', 'lead-01'])('demo case %s yields no pair', (id) => {
  const lines = bookletLines(readFileSync(new URL(`../../data/cases/${id}/booklet.txt`, import.meta.url), 'utf8'));
  const entries = lines
    .slice(1)
    .filter((line) => mayRecordDose(line.text))
    .map((line) => readEntry(line)!);
  expect(possibleSameDose(entries)).toEqual(none);
});
