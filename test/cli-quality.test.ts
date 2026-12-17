import { spawnSync } from 'node:child_process';
import { mkdir, mkdtemp, readdir, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { leaks } from '../src/agent/mask.ts';
import { qualityOf } from '../src/data/quality.ts';
import { readIdentity } from '../src/run.ts';

const POLICY = { id: 'possible-same-dose', version: 1 };

/** Runs `quality` as a separate process with no environment, as `assessCase` does for `assess`. */
const quality = (casesDir: string, caseId?: string) =>
  spawnSync(process.execPath, ['src/cli.ts', 'quality', ...(caseId === undefined ? [] : [caseId]), '--cases', casesDir], { encoding: 'utf8', env: {} });

async function casesWith(booklets: Record<string, { booklet: string; parent?: string }>) {
  const casesDir = await mkdtemp(join(tmpdir(), 'cases-'));
  for (const [id, { booklet, parent }] of Object.entries(booklets)) {
    await mkdir(join(casesDir, id));
    await writeFile(join(casesDir, id, 'booklet.txt'), booklet);
    if (parent !== undefined) await writeFile(join(casesDir, id, 'parent.txt'), parent);
  }
  await writeFile(join(casesDir, 'index.json'), '[]');
  return casesDir;
}

const MESSY = [
  'Name: Ada Example  ID: T0000009Z',
  'Immunisation record',
  'MMR Priorix 13 Oct 2026 Lot AB123C',
  'MMR Priorix 27 Oct 2026 Lot CD456E (South Clinic)',
  'MMR M-M-R II 13/10/2026',
  'MMR MMR-II 03/04/2027 Lot EF789G',
  'Varicella Varivaks 2026-10-13 Lot GH012I',
  '',
].join('\n');

test('quality lists each data problem of a case by line id, citing possible-same-dose for its pairs', async () => {
  const casesDir = await casesWith({ messy: { booklet: MESSY, parent: 'Father thinks a chickenpox vaccine was given abroad\n' } });
  const run = quality(casesDir, 'messy');
  expect(run.stderr).toBe('');
  expect(JSON.parse(run.stdout)).toEqual({
    case: 'messy',
    possibleDuplicates: [{ lines: ['S1-L3', 'S1-L5'], policy: POLICY }],
    possibleConflicts: [{ lines: ['S1-L3', 'S1-L4'], policy: POLICY }],
    missingLot: ['S1-L5'],
    unknownProducts: [{ line: 'S1-L6', awaitingApproval: { id: 'alias:MMR-II', version: 1 } }, { line: 'S1-L7' }],
    twoReadings: ['S1-L6'],
    unreadDates: ['S1-L7'],
    leads: ['S2-L1'],
  });
});

test('quality without a case prints one record per case directory, sorted, the same bytes each run', async () => {
  const casesDir = await casesWith({ second: { booklet: MESSY }, first: { booklet: 'Name: X\nRecord\nMMR Priorix 13 Oct 2026 Lot AB123C\n' } });
  const run = quality(casesDir);
  expect(run.status).toBe(0);
  expect((JSON.parse(run.stdout) as { case: string }[]).map((record) => record.case)).toEqual(['first', 'second']);
  expect(JSON.parse(run.stdout)[0]).toEqual({
    case: 'first',
    possibleDuplicates: [],
    possibleConflicts: [],
    missingLot: [],
    unknownProducts: [],
    twoReadings: [],
    unreadDates: [],
    leads: [],
  });
  expect(quality(casesDir).stdout).toBe(run.stdout);
});

// Check 3: the report holds line ids and knowledge keys only, so no identity value reaches it.
test('no generated case leaks an identity value into its record', async () => {
  for (const id of (await readdir('data/generated', { withFileTypes: true })).filter((entry) => entry.isDirectory()).map((entry) => entry.name)) {
    const caseDir = join('data/generated', id);
    expect(leaks(await qualityOf(caseDir), await readIdentity(join(caseDir, 'identity.json'))), id).toBe(false);
  }
});

// Code review of PR A, finding 1: a date in a parsed format with no valid reading is rejected by verification, so the
// report lists it as unread.
test('quality lists an impossible date in either parsed format as unread', async () => {
  const casesDir = await casesWith({ impossible: { booklet: 'Name: X\nRecord\nMMR Priorix 31 Feb 2025 Lot A\nMMR Priorix 31/02/2025 Lot B\n' } });
  expect(JSON.parse(quality(casesDir, 'impossible').stdout)).toMatchObject({ unreadDates: ['S1-L3', 'S1-L4'] });
});
