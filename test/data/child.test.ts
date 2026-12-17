import { mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { readChild } from '../../src/data/child.ts';
import { assessCase, hard01Copy } from '../cli.ts';

async function childFile(text: string) {
  const path = join(await mkdtemp(join(tmpdir(), 'child-')), 'child.json');
  await writeFile(path, text);
  return path;
}

// Spec 003 decision 3: the date of birth and visit date are synthetic inputs, checked at the boundary.
test('a child.json with real dates, the birth on or before the visit, is read', async () => {
  expect(await readChild(await childFile('{ "dob": "2023-06-15", "visit": "2025-05-20" }'))).toEqual({ dob: '2023-06-15', visit: '2025-05-20' });
});

// Both ends of the accepted range (spec 003, decision 3): plausible years keep ages and ISO comparisons exact.
test('dates from 1900-01-01 to 2099-12-31 are accepted', async () => {
  expect(await readChild(await childFile('{ "dob": "1900-01-01", "visit": "2099-12-31" }'))).toEqual({ dob: '1900-01-01', visit: '2099-12-31' });
});

test.each([
  ['not JSON', '{'],
  ['a missing visit', '{ "dob": "2023-06-15" }'],
  ['a month that does not exist', '{ "dob": "2023-13-01", "visit": "2025-05-20" }'],
  ['day zero', '{ "dob": "2023-06-00", "visit": "2025-05-20" }'],
  ['a day the month lacks', '{ "dob": "2023-02-30", "visit": "2025-05-20" }'],
  ['a date with a time', '{ "dob": "2023-06-15T00:00", "visit": "2025-05-20" }'],
  ['a birth after the visit', '{ "dob": "2025-05-21", "visit": "2025-05-20" }'],
  ['a birth before 1900', '{ "dob": "1899-12-31", "visit": "2025-05-20" }'],
  ['a visit after 2099', '{ "dob": "2023-06-15", "visit": "2100-01-01" }'],
])('%s is an error', async (_, text) => {
  await expect(readChild(await childFile(text))).rejects.toThrow(/child\.json/);
});

test('a missing or malformed child.json makes the CLI exit non-zero with no assessment', async () => {
  const copy = await hard01Copy();
  await writeFile(join(copy.casesDir, 'hard-01', 'child.json'), '{ "dob": "2023-06-15" }');
  const run = assessCase('hard-01', copy.casesDir);
  expect(run.status).not.toBe(0);
  expect(run.stdout).toBe('');
  expect(run.stderr).toMatch(/child\.json/);
});
