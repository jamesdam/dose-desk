import { rm } from 'node:fs/promises';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { answerFrom, travelFrom } from '../../src/decide/inputs.ts';
import type { LineId, RecollectionLineId } from '../../src/types.ts';
import { assessCase, caseCopy } from '../cli.ts';

const assessed = (stdout: string) => JSON.parse(stdout) as Record<string, unknown>;
const pointer = (source: 'S1' | 'S2', line: number, text: string) => ({ source, line, text });
const DOSE = pointer('S1', 3, 'MMR Priorix 10 Jan 2025');
const UNSURE = pointer('S2', 2, 'She is not sure about chickenpox');

// Spec 005 check 9 (invariant 4, decision 3): parent.txt is S2, a recollection; its lines become leads, never entries.
// Rules 1 and 3: the model's pointer into S2 is a lead, and an S2 line with a sign of a dose that no pointer names is
// listed as a lead by code.
test('lead-01: the booklet dose is an entry, and both parent lines are leads', () => {
  const assessment = assessed(assessCase('lead-01').stdout);
  expect(assessment.kind).toBe('assessed');
  expect((assessment.entries as { line: string }[]).map((entry) => entry.line)).toEqual(['S1-L3']);
  expect(assessment.leads).toEqual(['S2-L1', 'S2-L2']);
});

test('rule 1: a pointer into S2 is a lead whichever array it arrives in', async () => {
  const copy = await caseCopy('lead-01');
  await copy.editRecording((recording) => {
    recording.entries.push(UNSURE);
    delete recording.leads;
  });
  expect(assessCase('lead-01', copy.casesDir).stdout).toBe(assessCase('lead-01').stdout);
});

test('rule 2: a leads pointer into S1 never covers its line, so coverage_gap escalates', async () => {
  const copy = await caseCopy('lead-01');
  await copy.editRecording((recording) => {
    recording.entries = [];
    recording.leads = [DOSE, UNSURE];
  });
  expect(assessed(assessCase('lead-01', copy.casesDir).stdout)).toEqual({ kind: 'escalated', reason: 'coverage_gap', lines: ['S1-L3'] });
});

test('rule 4: without its leads, the assessment is byte-identical to the case with no parent.txt', async () => {
  const copy = await caseCopy('lead-01');
  await rm(join(copy.casesDir, 'lead-01', 'parent.txt'));
  await copy.recordMissing({ entries: [DOSE], narrative: 'One MMR dose is recorded.' });
  const { leads, ...withoutLeads } = assessed(assessCase('lead-01').stdout);
  expect(leads).toBeDefined();
  expect(assessCase('lead-01', copy.casesDir).stdout).toBe(`${JSON.stringify(withoutLeads, null, 2)}\n`);
});

test('answers and travel naming an S2 line are rejected at the boundary', () => {
  expect(() => answerFrom('S2-L1=2025-03-01')).toThrow(/S1-L<n>/);
  expect(() => travelFrom('S2-L1')).toThrow(/S1-L<n>/);
  expect(assessCase('lead-01', 'data/cases', ['--travel', 'S2-L1']).status).not.toBe(0);
});

test("a lead's line id can't be built as an entry's", () => {
  const lead: RecollectionLineId = 'S2-L1';
  // @ts-expect-error An entry's line is S1-L<n>; a lead's is S2-L<n>.
  const entryLine: LineId = lead;
  expect(entryLine).toBe('S2-L1');
});
