import { expect, test } from 'vitest';
import { bookletLines } from '../../src/data/booklet.ts';
import { verify } from '../../src/decide/verify.ts';

const booklet = (text: string) => {
  const lines = bookletLines(text);
  return { lines, maskedLines: lines };
};
const hard01 = booklet('Name: [REDACTED]\nImmunisation record\nMMR Priorix 11 Feb 2025\nMMR Priorix 03/04/2025\n');
const L3 = { source: 'S1', line: 3, text: 'MMR Priorix 11 Feb 2025' };
const L4 = { source: 'S1', line: 4, text: 'MMR Priorix 03/04/2025' };
const priorix = { product: { id: 'Priorix', version: 1 }, alias: { id: 'alias:Priorix', version: 1 }, antigens: ['measles', 'mumps', 'rubella'] };

const check = (entries: unknown[], { lines, maskedLines } = hard01) => verify({ entries }, lines, maskedLines, { lines: [], masked: [] });

test('verified whole-line pointers become entries with every reading, read by code', () => {
  expect(check([L3, L4])).toEqual({
    kind: 'verified',
    entries: [
      { line: 'S1-L3', ...priorix, readings: ['2025-02-11'] },
      { line: 'S1-L4', ...priorix, readings: ['2025-03-04', '2025-04-03'] },
    ],
    written: new Map([
      ['S1-L3', '11 Feb 2025'],
      ['S1-L4', '03/04/2025'],
    ]),
    leads: [],
    links: [],
  });
});

test('duplicated or reordered pointers give the same entries', () => {
  expect(check([L4, L3, L4])).toEqual(check([L3, L4]));
});

test('a bad pointer is rejected even when a good pointer to the same line comes before or after it', () => {
  const partial = { ...L4, text: 'Priorix' };
  const rejected = { kind: 'escalated', reason: 'pointer_rejected', lines: ['S1-L4'] };
  expect(check([partial, L3, L4])).toEqual(rejected);
  expect(check([L4, L3, partial])).toEqual(rejected);
});

test('a pointer that is not the exact whole masked line is rejected', () => {
  expect(check([L3, { ...L4, text: 'MMR Priorix 03/04/2O25' }])).toEqual({ kind: 'escalated', reason: 'pointer_rejected', lines: ['S1-L4'] });
  expect(check([L3, { ...L4, text: 'MMR Priorix' }])).toEqual({ kind: 'escalated', reason: 'pointer_rejected', lines: ['S1-L4'] });
  expect(check([L3, L4, { source: 'S1', line: 9, text: 'MMR Priorix 03/04/2025' }])).toEqual({
    kind: 'escalated',
    reason: 'pointer_rejected',
    lines: ['S1-L9'],
  });
  const lines = bookletLines('Leo MMR Priorix 11 Feb 2025');
  const maskedLines = bookletLines('[REDACTED] MMR Priorix 11 Feb 2025');
  expect(check([{ source: 'S1', line: 1, text: 'Leo MMR Priorix 11 Feb 2025' }], { lines, maskedLines })).toMatchObject({ reason: 'pointer_rejected' });
  expect(check([{ source: 'S1', line: 1, text: '[REDACTED] MMR Priorix 11 Feb 2025' }], { lines, maskedLines })).toMatchObject({ kind: 'verified' });
});

test('an accepted entry without exactly one readable date, or with two product mentions, escalates', () => {
  const unreadable = (line: string) => check([{ source: 'S1', line: 1, text: line }], booklet(line));
  const escalation = { kind: 'escalated', reason: 'entry_unreadable', lines: ['S1-L1'] };
  expect(unreadable('Immunisation record')).toEqual(escalation);
  expect(unreadable('MMR Priorix 11 Feb 2025 03/04/2025')).toEqual(escalation);
  expect(unreadable('MMR Priorix 31/04/2025')).toEqual(escalation);
  expect(unreadable('MMR Priorix 2025-02-11')).toEqual(escalation);
});

// Spec 003 check 6 and SPEC.md, Products: an entry whose product can't be mapped is unsupported with a visible reason,
// never zero doses; a proposed alias names itself as awaiting approval.
test('a dated line with an unmapped product or a proposed alias is an unsupported entry', () => {
  const read = (line: string) => check([{ source: 'S1', line: 1, text: line }], booklet(line));
  const unsupported = { line: 'S1-L1', readings: ['2025-03-04', '2025-04-03'], status: 'unsupported', policy: { id: 'unknown-product', version: 1 } };
  const written = new Map([['S1-L1', '03/04/2025']]);
  expect(read('MMRV Priorix-Tetra 03/04/2025')).toEqual({ kind: 'verified', entries: [unsupported], written, leads: [], links: [] });
  expect(read('MMR MMR-II 03/04/2025')).toEqual({
    kind: 'verified',
    entries: [{ ...unsupported, awaitingApproval: { id: 'alias:MMR-II', version: 1 } }],
    written,
    leads: [],
    links: [],
  });
});

test('an entry with an approved alias is read with its product', () => {
  const unreadable = (line: string) => check([{ source: 'S1', line: 1, text: line }], booklet(line));
  // Spec 003 check 5: varicella's rules are wired, so a VARIVAX entry is read.
  expect(unreadable('VAR Varivax 11 Feb 2025')).toEqual({
    kind: 'verified',
    entries: [
      { line: 'S1-L1', product: { id: 'VARIVAX', version: 1 }, alias: { id: 'alias:Varivax', version: 1 }, antigens: ['varicella'], readings: ['2025-02-11'] },
    ],
    written: new Map([['S1-L1', '11 Feb 2025']]),
    leads: [],
    links: [],
  });
  expect(unreadable('MMR M-M-R II 11 Feb 2025')).toEqual({
    kind: 'verified',
    entries: [
      {
        line: 'S1-L1',
        product: { id: 'M-M-R II', version: 1 },
        alias: { id: 'alias:M-M-R II', version: 1 },
        antigens: ['measles', 'mumps', 'rubella'],
        readings: ['2025-02-11'],
      },
    ],
    written: new Map([['S1-L1', '11 Feb 2025']]),
    leads: [],
    links: [],
  });
});

// Two product mentions on one line may be two doses merged into one entry, so the line can't be read as one dose.
test('a line naming a product twice escalates instead of collapsing into one dose', () => {
  const merged = booklet('Priorix 11 Feb 2025\nM-M-R II M-M-R II 11 Mar 2025\n');
  const pointers = merged.lines.map((line, index) => ({ source: 'S1', line: index + 1, text: line.text }));
  expect(check(pointers, merged)).toEqual({ kind: 'escalated', reason: 'entry_unreadable', lines: ['S1-L2'] });
});

test('an unpointed line naming a proposed alias is a coverage gap', () => {
  const doses = booklet('MMR Priorix 11 Feb 2025\nMMR-II given\n');
  expect(check([{ source: 'S1', line: 1, text: 'MMR Priorix 11 Feb 2025' }], doses)).toEqual({ kind: 'escalated', reason: 'coverage_gap', lines: ['S1-L2'] });
});

test('a date-like line that no accepted pointer covers is a coverage gap', () => {
  expect(check([L3])).toEqual({ kind: 'escalated', reason: 'coverage_gap', lines: ['S1-L4'] });
  const withIsoLine = booklet('MMR Priorix 11 Feb 2025\nVAR 2025-06-01\n');
  expect(check([{ source: 'S1', line: 1, text: 'MMR Priorix 11 Feb 2025' }], withIsoLine)).toEqual({
    kind: 'escalated',
    reason: 'coverage_gap',
    lines: ['S1-L2'],
  });
});

test('an unpointed line naming an approved product or a month is a coverage gap, even with no date-like number', () => {
  const doses = booklet('MMR Priorix 11 Feb 2025\nMMR Priorix 5 Mar 25\nMMR Priorix 3rd April\nVAR given 2nd June\nPriorix given\n');
  expect(check([{ source: 'S1', line: 1, text: 'MMR Priorix 11 Feb 2025' }], doses)).toEqual({
    kind: 'escalated',
    reason: 'coverage_gap',
    lines: ['S1-L2', 'S1-L3', 'S1-L4', 'S1-L5'],
  });
});

test('a response that is not a list of pointers fails loudly', () => {
  expect(() => verify({ entries: [{ line: '4' }] }, hard01.lines, hard01.maskedLines, { lines: [], masked: [] })).toThrow(/not a list of pointers/);
});

// Spec 005 check 9, rule 2 (review C-F1): a booklet line the model files as a lead covers nothing, so it still needs a
// verified entry, even when its text has no date, month or alias for the fallback to notice.
test('an undated booklet dose filed as a lead is a coverage gap, and filed as an entry is unreadable', () => {
  const doses = booklet('MMR Priorix 11 Feb 2025\nMMR second dose given\n');
  const first = { source: 'S1', line: 1, text: 'MMR Priorix 11 Feb 2025' };
  const second = { source: 'S1', line: 2, text: 'MMR second dose given' };
  const none = { lines: [], masked: [] };
  expect(verify({ entries: [first], leads: [second] }, doses.lines, doses.maskedLines, none)).toEqual({
    kind: 'escalated',
    reason: 'coverage_gap',
    lines: ['S1-L2'],
  });
  expect(verify({ entries: [first, second] }, doses.lines, doses.maskedLines, none)).toEqual({
    kind: 'escalated',
    reason: 'entry_unreadable',
    lines: ['S1-L2'],
  });
});

// Review C-F5: a booklet pointer in `leads` is checked as a whole line like one in `entries`, so a shortened quote
// can't take an undated dose out of the coverage check.
test('a booklet lead quoting part of its line is rejected, as an entry pointer would be', () => {
  const doses = booklet('MMR Priorix 11 Feb 2025\nMMR second dose given\n');
  const first = { source: 'S1', line: 1, text: 'MMR Priorix 11 Feb 2025' };
  const shortened = { source: 'S1', line: 2, text: 'MMR second dose' };
  const none = { lines: [], masked: [] };
  const rejected = { kind: 'escalated', reason: 'pointer_rejected', lines: ['S1-L2'] };
  expect(verify({ entries: [first], leads: [shortened] }, doses.lines, doses.maskedLines, none)).toEqual(rejected);
  expect(verify({ entries: [first, shortened] }, doses.lines, doses.maskedLines, none)).toEqual(rejected);
});
