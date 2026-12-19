import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from 'vitest';

// The documented entry point (README: `pnpm --silent cli`), so pnpm's own echo and lifecycle lines are out and anything else
// on stderr is ours. It runs in a temporary project with no .env, so a developer's .env cannot change a result (spec 005
// check 3): the project's script points at this checkout's source and its `data` is a link to the committed data.
const ROOT = process.cwd();
const PROJECT = mkdtempSync(join(tmpdir(), 'project-'));
const script = (JSON.parse(readFileSync('package.json', 'utf8')) as { scripts: { cli: string } }).scripts.cli.replace(/(\.\/)?src\//g, `${ROOT}/src/`);
writeFileSync(join(PROJECT, 'package.json'), JSON.stringify({ scripts: { cli: script } }));
symlinkSync(join(ROOT, 'data'), join(PROJECT, 'data'));
const ENV = { PATH: process.env.PATH ?? '', HOME: process.env.HOME ?? '', DOSE_DESK_MODE: 'replay', DOSE_DESK_MODEL: 'hand-authored' };
const cli = (args: string[], env: Record<string, string> = {}) =>
  spawnSync('pnpm', ['--silent', 'cli', ...args], { cwd: PROJECT, encoding: 'utf8', env: { ...ENV, ...env } });

const runsDir = () => join(mkdtempSync(join(tmpdir(), 'runs ')), 'with space');

/** One plain line on stderr, nothing on stdout, and no stack trace (spec 013 checks 6 and 7). */
function expectOneLine(run: ReturnType<typeof cli>, status: number, message: RegExp) {
  expect(run.status).toBe(status);
  expect(run.stdout).toBe('');
  expect(run.stderr.trimEnd().split('\n')).toHaveLength(1);
  expect(run.stderr).toMatch(message);
  expect(run.stderr).not.toMatch(/\bat .*\(|node:internal|ELIFECYCLE|\.env/);
}

test('a generated case with no recording for the default label names the case and label and prints a recovery command that works', () => {
  const runs = runsDir();
  const run = cli(['assess', 'gen-037', '--cases', 'data/generated', '--runs', runs]);
  expectOneLine(run, 1, /gen-037 .*hand-authored/);
  const printed = /run: (.*)\n$/.exec(run.stderr)![1]!;
  expect(printed).toBe(`DOSE_DESK_MODEL=small pnpm --silent cli assess gen-037 --cases data/generated --runs '${runs}' --recordings data/recordings`);
  // The failed run is logged like any other.
  const [log] = readdirSync(runs);
  expect(readFileSync(join(runs, log!), 'utf8')).toContain('run_failed');
  const recovered = spawnSync('sh', ['-c', printed], { cwd: PROJECT, encoding: 'utf8', env: ENV });
  expect(recovered.status).toBe(0);
  expect(recovered.stderr).toBe('');
  expect(JSON.parse(recovered.stdout)).toHaveProperty('kind');
});

test('the recovery command keeps the answers and approvals that were given', () => {
  const run = cli(['assess', 'gen-037', '--cases', 'data/generated', '--runs', runsDir(), '--answer', "S1-L1=I don't know", '--travel', 'S1-L2']);
  expect(run.stderr).toContain(`--answer 'S1-L1=I don'\\''t know' --travel S1-L2 --runs`);
});

test('a demo case with a wrong recordings root gets a plain message and no fallback', () => {
  const run = cli(['assess', 'hard-01', '--recordings', 'data/recordings', '--runs', runsDir()]);
  expectOneLine(run, 1, /hard-01 .*hand-authored.*data\/recordings\/hand-authored\/hard-01/);
  expect(run.stderr).not.toContain('run:');
});

test('an empty case directory reports its missing booklet, not a missing recording', () => {
  const cases = mkdtempSync(join(tmpdir(), 'cases-'));
  mkdirSync(join(cases, 'empty'));
  expectOneLine(cli(['assess', 'empty', '--cases', cases, '--runs', runsDir()]), 1, /booklet\.txt/);
});

test.each([
  ['an unknown case', ['assess', 'gen-037'], /unknown case gen-037/],
  ['a missing approvals file', ['assess', 'routine-01', '--approvals', '/nope.json'], /\/nope\.json/],
  ['an answer naming no entry', ['assess', 'hard-01', '--answer', 'S1-L9=2025-01-01'], /S1-L9 names no entry/],
  ['an unknown option', ['assess', 'hard-01', '--bogus'], /--bogus/],
  ['a day-first date', ['assess', 'hard-01', '--answer', 'S1-L4=31/02/2025'], /YYYY-MM-DD/],
  ['a date the calendar lacks', ['assess', 'hard-01', '--answer', 'S1-L4=2025-02-31'], /2025-02-31 is not a real date/],
])('%s prints one plain line and exits 1', (_name, args, message) => {
  expectOneLine(cli([...args, '--runs', runsDir()]), 1, message);
});

test('an unknown model label prints one plain line and exits 1', () => {
  expectOneLine(cli(['assess', 'hard-01', '--runs', runsDir()], { DOSE_DESK_MODEL: 'nope' }), 1, /DOSE_DESK_MODEL must be one of/);
});

test.each([
  ['no command', []],
  ['an unknown command', ['frobnicate']],
  ['assess without a case', ['assess']],
  ['an extra positional on assess', ['assess', 'hard-01', 'extra']],
  ['an extra positional on quality', ['quality', 'hard-01', 'extra']],
  ['an assess option on quality', ['quality', 'hard-01', '--approvals', 'missing.json']],
  ['an option with no value', ['assess', 'hard-01', '--approvals']],
  ['a case id that climbs out of the cases directory', ['assess', '../cases/hard-01', '--cases', 'data/generated', '--recordings', 'data/recordings']],
  ['a case id holding a separator on quality', ['quality', 'a/b']],
])('%s prints one usage line and exits 2', (_name, args) => {
  expectOneLine(cli(args), 2, /^Usage: pnpm cli assess .* \| pnpm cli quality/);
});
