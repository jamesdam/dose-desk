import { mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { approvalsFrom } from '../../src/decide/approvals.ts';
import { assess } from '../../src/decide/assess.ts';
import { POLICIES } from '../../src/knowledge/policies.ts';
import { ALIASES, PRODUCTS } from '../../src/knowledge/products.ts';
import type { ApprovalRecord, Assessment, Child, Entry, IsoDate, Verdict } from '../../src/types.ts';
import { assessCase } from '../cli.ts';
import { CURRENT } from '../knowledge/current.ts';

const P2: ApprovalRecord = {
  item: { id: 'P2', version: 2 },
  role: 'medical lead',
  basis: 'Synthetic sign-off for the test',
  date: '2026-12-17',
  simulated: true,
};
const MMR_II: ApprovalRecord = { ...P2, item: ALIASES['alias:MMR-II'].key };

// ADR 0011, decision 4: a submission names the exact current proposed item and version, the medical-lead role, a
// non-blank basis, a date and the marker, once per item; anything else is an error, never an assessment.
test.each([
  ['a wrong version', [{ ...P2, item: { id: 'P2', version: 1 } }], /P2 v1/],
  ['an approved item', [{ ...P2, item: { id: 'R2', version: 1 } }], /R2 v1/],
  ['an unknown item', [{ ...P2, item: { id: 'P9', version: 1 } }], /P9 v1/],
  ['another role', [{ ...P2, role: 'nurse' }], /role/],
  ['a blank basis', [{ ...P2, basis: '  ' }], /basis/],
  ['a bad date', [{ ...P2, date: '2026-02-30' }], /date/],
  ['a missing marker', [{ ...P2, simulated: undefined }], /simulated/],
  ['a second record for the same item', [P2, { ...P2, basis: 'Again' }], /P2.*twice/],
])('rejects %s', (_, records, message) => {
  expect(() => approvalsFrom(records)).toThrow(message);
});

test('accepts a record for a proposed rule and one for a proposed alias', () => {
  expect(approvalsFrom([P2, MMR_II])).toEqual([P2, MMR_II]);
});

const CHILD: Child = { dob: '2020-01-15', visit: '2034-12-31' };
// M-M-R II at 12 months, MMR-II 25 days later (inside P2's grace), and an unmapped product later still.
const L1: Entry = {
  line: 'S1-L1',
  product: PRODUCTS['M-M-R II'].key,
  alias: ALIASES['alias:M-M-R II'].key,
  antigens: PRODUCTS['M-M-R II'].antigens,
  readings: ['2021-01-20'],
};
const unsupported = { status: 'unsupported', policy: POLICIES['unknown-product'].key } as const;
const L2: Entry = { line: 'S1-L2', readings: ['2021-02-14'], ...unsupported, awaitingApproval: ALIASES['alias:MMR-II'].key };
const L3: Entry = { line: 'S1-L3', readings: ['2023-06-01'], ...unsupported };

const assessedWith = (approvals: readonly ApprovalRecord[]) => {
  const assessment: Assessment = assess([L1, L2, L3], CHILD, [], [], { ...CURRENT, approvals });
  if (assessment.kind !== 'assessed') throw new Error(`expected an assessment, got ${assessment.reason}`);
  return assessment;
};
const on = (line: Entry['line'], verdicts: readonly Verdict[]) => verdicts.filter((verdict) => verdict.line === line);

// Spec 003 check 7: approving alias:MMR-II reads its entries as M-M-R II and changes only the verdicts that depend on
// them; the unmapped line stays unsupported, and the alias pins no rule dimension.
test('approving alias:MMR-II changes only what depends on its entries', () => {
  const before = assessedWith([]);
  const after = assessedWith([MMR_II]);
  expect(after.entries).toEqual([L1, { line: 'S1-L2', product: L1.product, alias: MMR_II.item, antigens: L1.antigens, readings: L2.readings }, L3]);
  expect(on('S1-L1', after.verdicts)).toEqual(on('S1-L1', before.verdicts));
  expect(on('S1-L2', after.verdicts).map((verdict) => [verdict.status, 'splitBy' in verdict && verdict.splitBy, verdict.because.approvals])).toEqual(
    Array(3).fill(['needs_review', ['rule:P2'], [MMR_II.item]]),
  );
});

test('approving P2 pins rule:P2 in force and no product dimension', () => {
  expect(assessedWith([P2]).entries).toEqual([L1, L2, L3]);
  const both = assessedWith([P2, MMR_II]);
  expect(on('S1-L2', both.verdicts).map((verdict) => [verdict.status, verdict.because.dimensions, verdict.because.approvals])).toEqual(
    Array(3).fill(['counts', ['rule:P2'], [MMR_II.item, P2.item]]),
  );
});

test('--approvals reads the file at the boundary, and a stale record exits non-zero', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'approvals-'));
  const valid = join(dir, 'valid.json');
  const stale = join(dir, 'stale.json');
  await writeFile(valid, JSON.stringify([P2]));
  await writeFile(stale, JSON.stringify([{ ...P2, item: { id: 'P2', version: 1 } }]));
  // No verdict in hard-01 turns on P2, so approving it changes nothing there.
  expect(assessCase('hard-01', 'data/cases', ['--approvals', valid])).toEqual(assessCase('hard-01'));
  const rejected = assessCase('hard-01', 'data/cases', ['--approvals', stale]);
  expect(rejected.status).not.toBe(0);
  expect(rejected.stderr).toMatch(/P2 v1/);
});

// Code review of PR 4, finding 1: an approval that decided an earlier dose, or ruled out an earlier dose's content, is
// one a later verdict relies on, even when that verdict never consults it directly.
const priorix = (line: Entry['line'], date: IsoDate): Entry => ({
  line,
  product: PRODUCTS.Priorix.key,
  alias: ALIASES['alias:Priorix'].key,
  antigens: PRODUCTS.Priorix.antigens,
  readings: [date],
});
const lastVerdicts = (entries: readonly Entry[], approvals: readonly ApprovalRecord[]) => {
  const assessment = assess(entries, CHILD, [], [], { ...CURRENT, approvals });
  if (assessment.kind !== 'assessed') throw new Error(`expected an assessment, got ${assessment.reason}`);
  return on(entries.at(-1)!.line, assessment.verdicts).map((verdict) => [verdict.antigen, verdict.status, verdict.because.approvals]);
};

test('a dose after a series that P2 completed names the P2 approval', () => {
  const entries = [priorix('S1-L1', '2022-01-01'), priorix('S1-L2', '2022-01-26'), priorix('S1-L3', '2022-03-02')];
  expect(lastVerdicts(entries, [P2])).toEqual(['measles', 'mumps', 'rubella'].map((antigen) => [antigen, 'extraneous', [P2.item]]));
});

test('a varicella dose after an MMR-II entry names the alias approval that ruled out a varicella content', () => {
  const entries: Entry[] = [
    { line: 'S1-L1', readings: ['2022-01-01'], ...unsupported, awaitingApproval: ALIASES['alias:MMR-II'].key },
    {
      line: 'S1-L2',
      product: PRODUCTS.VARIVAX.key,
      alias: ALIASES['alias:Varivax'].key,
      antigens: PRODUCTS.VARIVAX.antigens,
      readings: ['2022-02-05'],
    },
  ];
  expect(lastVerdicts(entries, [MMR_II])).toEqual([['varicella', 'counts', [MMR_II.item]]]);
});

// Code review of PR 4, finding 3: approving P4 settles an under-13 varicella pair 35 days apart, which counts under P4.
test('approving P4 settles a 35-day varicella pair under 13 as counts', () => {
  const varivax = (line: Entry['line'], date: IsoDate): Entry => ({
    line,
    product: PRODUCTS.VARIVAX.key,
    alias: ALIASES['alias:Varivax'].key,
    antigens: PRODUCTS.VARIVAX.antigens,
    readings: [date],
  });
  const P4: ApprovalRecord = { ...P2, item: { id: 'P4', version: 1 } };
  expect(lastVerdicts([varivax('S1-L1', '2022-01-01'), varivax('S1-L2', '2022-02-05')], [P4])).toEqual([['varicella', 'counts', [P4.item]]]);
});

test('a record for an earlier version pins nothing, even passed in memory', () => {
  const stale: ApprovalRecord = { ...P2, item: { id: 'P2', version: 1 } };
  expect(on('S1-L2', assessedWith([MMR_II, stale]).verdicts).map((verdict) => 'splitBy' in verdict && verdict.splitBy)).toEqual(Array(3).fill(['rule:P2']));
});

// Re-review of PR 4: an MMR-II entry on the same day as an earlier line follows it in the walk, and a same-day entry
// can't trigger P1, so no content of it can change that line: approving the alias leaves line 1's verdicts whole.
test('approving a later same-day alias leaves the earlier sibling untouched', () => {
  const entries: Entry[] = [
    { ...L1, readings: ['2022-01-01'] },
    { line: 'S1-L2', readings: ['2022-01-01'], ...unsupported, awaitingApproval: ALIASES['alias:MMR-II'].key },
  ];
  const first = (approvals: readonly ApprovalRecord[]) => {
    const assessment = assess(entries, CHILD, [], [], { ...CURRENT, approvals });
    if (assessment.kind !== 'assessed') throw new Error(`expected an assessment, got ${assessment.reason}`);
    return on('S1-L1', assessment.verdicts);
  };
  expect(first([MMR_II])).toEqual(first([]));
});
