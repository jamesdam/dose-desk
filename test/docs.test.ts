import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { expect, test } from 'vitest';

// Spec 011 check 6: the docs name what exists. A link that points nowhere, or a table naming a test that was never written,
// would claim more than the repository holds.

/** The relative link targets of a Markdown file, resolved from its directory; web links and anchors are left out. */
const links = (path: string) =>
  [...readFileSync(path, 'utf8').matchAll(/\]\(([^)#\s]+)(#[^)]*)?\)/g)]
    .map(([, target]) => target!)
    .filter((target) => !/^[a-z]+:/.test(target))
    .map((target) => join(dirname(path), target));

test("SPEC.md's invariant table names a test file for each of the 12 invariants, and each file exists", () => {
  const rows = readFileSync('docs/SPEC.md', 'utf8')
    .split('\n')
    .filter((line) => /^\| \d+ \| .*\| tested/.test(line));
  expect(rows.map((row) => Number(row.split('|')[1]))).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
  for (const row of rows) {
    const named = [...row.matchAll(/\]\((\.\.\/(?:test|web)\/[^)]+)\)/g)].map(([, target]) => join('docs', target!));
    expect(named.length, row).toBeGreaterThan(0);
    for (const file of named) expect(existsSync(file), file).toBe(true);
  }
});

test.each(['README.md', 'docs/SPEC.md'])('every relative link in %s points to a file that exists', (path) => {
  expect(links(path).filter((target) => !existsSync(target))).toEqual([]);
});
