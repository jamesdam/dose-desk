import { join } from 'node:path';
import { expect, test } from 'vitest';
import { qualityOf } from '../../src/data/quality.ts';
import type { Quality } from '../../src/types.ts';

// Spec 008 check 2: one test per problem S5a injects, on committed cases read from data/generated/ only, with no model
// and no network. Each id was picked from its booklet text.
const recordOf = (id: string) => qualityOf(join('data/generated', id));
const POLICY = { id: 'possible-same-dose', version: 1 };
const nothing = { possibleDuplicates: [], possibleConflicts: [], missingLot: [], unknownProducts: [], twoReadings: [], unreadDates: [], leads: [] };
const only = (id: string, problems: Partial<Quality>) => ({ case: id, ...nothing, ...problems });

test('ambiguous date: gen-005 line 6, 09/11/2024, reads two ways', async () => {
  expect(await recordOf('gen-005')).toEqual(only('gen-005', { twoReadings: ['S1-L6'] }));
});

test('unknown alias: gen-037 writes MMR-II, which awaits approval, with no lot', async () => {
  expect(await recordOf('gen-037')).toEqual(
    only('gen-037', { unknownProducts: [{ line: 'S1-L5', awaitingApproval: { id: 'alias:MMR-II', version: 1 } }], missingLot: ['S1-L5'], leads: ['S2-L1'] }),
  );
});

// No curated alias names Prioriks, so the line waits on the model's proposed name (spec 017) until a person approves it.
test('unknown alias: gen-016 misspells Priorix as Prioriks, which waits on the model proposal', async () => {
  expect(await recordOf('gen-016')).toEqual(
    only('gen-016', { unknownProducts: [{ line: 'S1-L3', awaitingApproval: { id: 'alias:Prioriks', version: 1 } }], missingLot: ['S1-L3'] }),
  );
});

test('duplicate: gen-003 writes one Priorix dose on 25 December twice, in two formats', async () => {
  expect(await recordOf('gen-003')).toEqual(only('gen-003', { possibleDuplicates: [{ lines: ['S1-L3', 'S1-L4'], policy: POLICY }], missingLot: ['S1-L5'] }));
});

test.each<[string, Partial<Quality>]>([
  ['gen-050', { missingLot: ['S1-L3'], leads: ['S2-L1'] }],
  ['gen-017', {}],
])('conflicting record: %s repeats a product 14 days later under a clinic stamp', async (id, others) => {
  expect(await recordOf(id)).toEqual(only(id, { possibleConflicts: [{ lines: ['S1-L3', 'S1-L4'], policy: POLICY }], ...others }));
});

test('missing lot: gen-002 line 3 has no Lot label', async () => {
  expect(await recordOf('gen-002')).toEqual(only('gen-002', { missingLot: ['S1-L3'] }));
});

test('recollection: gen-001 has a parent line, listed as a lead', async () => {
  expect(await recordOf('gen-001')).toEqual(only('gen-001', { leads: ['S2-L1'] }));
});

// Spec 014: the inconsistent format S5a injects is now read, so it is no longer a record problem.
test('inconsistent format: gen-004 writes ISO dates, which the parser reads, so only its missing lot is listed', async () => {
  expect(await recordOf('gen-004')).toEqual(only('gen-004', { missingLot: ['S1-L3'] }));
});

test('a clean case in a parsed format, gen-010, lists nothing', async () => {
  expect(await recordOf('gen-010')).toEqual(only('gen-010', {}));
});
