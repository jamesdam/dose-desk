import { expect, test } from 'vitest';
import { leaks, mask } from '../../src/agent/mask.ts';
import { toolsFor } from '../../src/agent/tools.ts';
import { bookletLines } from '../../src/data/booklet.ts';
import { possibleSameDose } from '../../src/decide/links.ts';
import { readEntry } from '../../src/decide/verify.ts';
import { IDENTITY } from '../planted.ts';

const BOOKLET = 'Name: Leo Marchetti  ID: T0000001A\nImmunisation record\nMMR Priorix 11 Feb 2025\nMMR Priorix 03/04/2025\nMMR Priorix 11/02/2025\n';
const lines = bookletLines(BOOKLET).map((line) => ({ ...line, text: mask(line.text, IDENTITY) }));
const tools = toolsFor(lines);

/** Calls a tool as the loop would; the tools are plain queries over the masked lines. */
const call = (name: keyof typeof tools, input: unknown) => {
  const { execute } = tools[name];
  if (!execute) throw new Error(`${name} has no execute`);
  return execute(input as never, { toolCallId: 't1', messages: [], context: undefined } as never);
};
const PRIORIX = { product: { id: 'Priorix', version: 1 }, antigens: ['measles', 'mumps', 'rubella'] };

// Spec 005 check 5: queries only, over masked text and code-read facts, with sources named S1 and never a path.
test('getPatientRecords and readBooklet name the source and give its masked lines', async () => {
  expect(await call('getPatientRecords', {})).toEqual([{ source: 'S1', kind: 'booklet', lines: 5 }]);
  const read = await call('readBooklet', { source: 'S1' });
  expect(read).toEqual(lines.map(({ id, text }) => ({ line: id, text })));
  expect(leaks(read, IDENTITY)).toBe(false);
});

test('resolveAlias gives each alias status, product and antigens from the knowledge table', async () => {
  expect(await call('resolveAlias', { text: 'MMR Priorix 11 Feb 2025' })).toEqual([
    { alias: { id: 'alias:Priorix', version: 1 }, status: 'approved', ...PRIORIX },
  ]);
  expect(await call('resolveAlias', { text: 'Priorix-Tetra' })).toEqual([]);
});

test('findPossibleDuplicates pairs lines with the same antigens and a shared date reading', async () => {
  expect(await call('findPossibleDuplicates', { lines: ['S1-L3', 'S1-L4', 'S1-L5'] })).toEqual([{ lines: ['S1-L3', 'S1-L5'], shared: ['2025-02-11'] }]);
});

// Spec 008 decision 1: one predicate. The tool returns the engine detector's duplicates, so a line whose alias awaits
// approval reads as unsupported and pairs with nothing, as in the engine.
test('findPossibleDuplicates returns the duplicates of the engine detector', async () => {
  const booklet = bookletLines(`${BOOKLET}MMR MMR-II 11 Feb 2025\n`);
  const ids = booklet.slice(2).map((line) => line.id);
  const { execute } = toolsFor(booklet).findPossibleDuplicates;
  const found = await execute!({ lines: ids }, { toolCallId: 't1', messages: [], context: undefined } as never);
  const { duplicates } = possibleSameDose(booklet.slice(2).flatMap((line) => readEntry(line) ?? []));
  expect(duplicates).toEqual([['S1-L3', 'S1-L5']]);
  expect(found).toEqual(duplicates.map((lines) => ({ lines, shared: ['2025-02-11'] })));
});

// Code review of PR A, finding 2: a repeated id is one line, so it never pairs with itself or doubles a pair.
test('findPossibleDuplicates reads a repeated line id once', async () => {
  expect(await call('findPossibleDuplicates', { lines: ['S1-L3', 'S1-L3', 'S1-L5'] })).toEqual([{ lines: ['S1-L3', 'S1-L5'], shared: ['2025-02-11'] }]);
});

test('compareEvidence gives each line products and readings, and the days between readings', async () => {
  expect(await call('compareEvidence', { first: 'S1-L3', second: 'S1-L4' })).toEqual({
    first: { line: 'S1-L3', products: ['Priorix'], readings: ['2025-02-11'] },
    second: { line: 'S1-L4', products: ['Priorix'], readings: ['2025-03-04', '2025-04-03'] },
    days: [21, 51],
  });
});

test('evaluateSchedule lists rule ids, versions, statuses and threshold wording, and no verdict', async () => {
  const rules = (await call('evaluateSchedule', {})) as Record<string, unknown>[];
  expect(rules).toContainEqual({ rule: 'R2', version: 1, status: 'approved', thresholds: ['4 weeks'] });
  expect(JSON.stringify(rules)).not.toMatch(/counts|does_not_count|needs_review/);
});

test('requestClarification only acknowledges, and escalate ends the loop without executing', async () => {
  expect(await call('requestClarification', { line: 'S1-L4', reason: 'which reading' })).toEqual({ acknowledged: true });
  expect(tools.escalate.execute).toBeUndefined();
});

test('inputs are validated, name sources S1 and lines S1-Ln, and never take a path', () => {
  const schemas = JSON.stringify(Object.values(tools).map((tool) => tool.inputSchema));
  expect(schemas).not.toMatch(/path|file|dir/i);
  expect(tools.readBooklet.inputSchema).toBeDefined();
  expect(() => (tools.compareEvidence.inputSchema as unknown as { parse: (value: unknown) => unknown }).parse({ first: '../x', second: 'S1-L1' })).toThrow();
});
