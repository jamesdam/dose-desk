import { spawnSync } from 'node:child_process';
import { expect, test } from 'vitest';

/** Runs the CLI as a separate process, as a person would; the environment is only what a case sets. */
const cli = (args: string[], env: Record<string, string> = {}) => spawnSync(process.execPath, ['src/cli.ts', ...args], { encoding: 'utf8', env });

/** One plain line on stderr, nothing on stdout, exit 1, and no stack trace (spec 013 checks 6 and 7). */
function expectOneLine(run: ReturnType<typeof cli>, message: RegExp) {
  expect(run.status).toBe(1);
  expect(run.stdout).toBe('');
  expect(run.stderr.trimEnd().split('\n')).toHaveLength(1);
  expect(run.stderr).toMatch(message);
  expect(run.stderr).not.toMatch(/\bat .*\(|node:internal/);
}

test('a generated case with no recording for the default label names the case, the label and the command that works', () => {
  const run = cli(['assess', 'gen-037', '--cases', 'data/generated']);
  expectOneLine(run, /gen-037.*hand-authored.*DOSE_DESK_MODEL=small pnpm cli assess gen-037 --cases data\/generated --recordings data\/recordings/);
});

test('the printed recovery command prints the assessment as JSON', () => {
  const run = cli(['assess', 'gen-037', '--cases', 'data/generated', '--recordings', 'data/recordings'], { DOSE_DESK_MODEL: 'small' });
  expect(run.status).toBe(0);
  expect(JSON.parse(run.stdout)).toHaveProperty('kind');
});

test.each([
  ['an unknown case', ['assess', 'gen-037'], /unknown case gen-037/],
  ['a missing approvals file', ['assess', 'routine-01', '--approvals', '/nope.json'], /\/nope\.json/],
  ['an answer naming no entry', ['assess', 'hard-01', '--answer', 'S1-L9=2025-01-01'], /S1-L9 names no entry/],
  ['an unknown option', ['assess', 'hard-01', '--bogus'], /--bogus/],
  ['a day-first date', ['assess', 'hard-01', '--answer', 'S1-L4=31/02/2025'], /YYYY-MM-DD/],
  ['a date the calendar lacks', ['assess', 'hard-01', '--answer', 'S1-L4=2025-02-31'], /2025-02-31 is not a real date/],
])('%s prints one plain line and exits 1', (_name, args, message) => {
  expectOneLine(cli(args), message);
});

test('an unknown model label prints one plain line and exits 1', () => {
  expectOneLine(cli(['assess', 'hard-01'], { DOSE_DESK_MODEL: 'nope' }), /DOSE_DESK_MODEL must be one of/);
});
