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

// Spec 011 check 6: the README tour says plainly what the demo and the evaluation do and don't show.
const readme = () => readFileSync('README.md', 'utf8');

test('the README tour has its sections in order, keeping the links and licence', () => {
  const headings = [...readme().matchAll(/^## (.+)$/gm)].map(([, heading]) => heading);
  expect(headings).toEqual(['The demo in three scenes', 'Run it', 'What the evaluation shows', 'Invariants', 'Designed but not built', 'Project documents']);
  expect(readme()).toContain('an MVP built as a forward-deployed engineering exercise');
  expect(readme()).toContain('Licensed under the [MIT License](LICENSE).');
});

test('the README says the model step is a hand-written replay and the operations scene and evaluation have no model', () => {
  expect(readme()).toContain('replayed from hand-written model replies, not live model output: one replay per run, whose only call is the final answer');
  expect(readme()).toContain('Scene 3 reads every case by code, with no model; model recordings of the generated cases are for the evaluation only.');
  expect(readme()).toContain('In the demo, recordings of a real model and multi-step investigation');
  expect(readme()).not.toContain('a working demo of an agent that investigates');
});

test("each scene's quoted line is a line of docs/demo.txt, so the README can't drift from the tour", () => {
  const quoted = [...readme().matchAll(/<br>`([^`]+)`/g)].map(([, line]) => line!);
  const transcript = readFileSync('docs/demo.txt', 'utf8')
    .split('\n')
    .map((line) => line.trim());
  expect(quoted).toHaveLength(3);
  expect(quoted.filter((line) => !transcript.includes(line))).toEqual([]);
});

// Spec 013 check 17: the commands a reader runs next are in "Run it", with the options a failed replay points to.
test("README's Run it section gives the eval and CLI commands and says the CLI prints JSON", () => {
  const section = readFileSync('README.md', 'utf8').split('## Run it')[1]!.split('\n## ')[0]!;
  for (const command of [
    'pnpm eval',
    'results.md',
    'pnpm --silent cli assess',
    'pnpm --silent cli quality',
    'exits 2',
    'JSON',
    '--cases',
    '--recordings',
    'DOSE_DESK_MODEL',
  ])
    expect(section, command).toContain(command);
});
