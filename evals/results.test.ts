import { mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeAll, expect, test, vi } from 'vitest';
import { readIndex } from '../src/server/ops.ts';
import type { Verdict } from '../src/types.ts';
import { fullSystem, readExpected, renderResults, trapRows, variantOne } from './results.ts';
import { score } from './score.ts';

// Spec 010 check 4: variant 1 runs the rules on each case's true history, scored against the clean hand labels.

/** The first seed-7 case of each template, read from its expected file. */
const firstOf = new Map<string, string>();
beforeAll(async () => {
  for (const { case: id } of await readIndex('data/generated')) {
    const { template } = await readExpected(id);
    if (!firstOf.has(template)) firstOf.set(template, id);
  }
});

test.each(['pinned-mmr-dose-2-reads-two-ways', 'pinned-varicella-dose-2-reads-two-ways'])(
  '%s gives no question and no pair in variant 1, and matches its clean labels',
  async (template) => {
    const { expected, assessment } = await variantOne(firstOf.get(template)!);
    if (assessment.kind !== 'assessed') throw new Error(`${template} is assessed in variant 1`);
    expect(assessment.question).toBeUndefined();
    expect(assessment.proposedLinks).toBeUndefined();
    expect(score(expected, assessment)).toMatchObject({ failures: [], critical: [] });
  },
);

test('variant 1 is matched by history position: swapping the two verdicts of mmr-gap-too-short fails', async () => {
  const { expected, assessment } = await variantOne(firstOf.get('mmr-gap-too-short')!);
  if (assessment.kind !== 'assessed') throw new Error('mmr-gap-too-short is assessed in variant 1');
  const statusOn = (line: string) => assessment.verdicts.find((verdict) => verdict.line === line && verdict.antigen === 'measles')!.status;
  expect([statusOn('S1-L1'), statusOn('S1-L2')]).toEqual(['counts', 'does_not_count']);
  const swapped = assessment.verdicts.map((verdict): Verdict => ({
    line: verdict.line,
    antigen: verdict.antigen,
    because: verdict.because,
    status: verdict.line === 'S1-L1' ? 'does_not_count' : 'counts',
  }));
  const scored = score(expected, { ...assessment, verdicts: swapped });
  expect(scored.verdicts.correct).toBe(0);
  expect(scored.critical.length).toBeGreaterThan(0);
});

test('an expected file that is not the shape the scorer reads is refused, naming it', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'expected-'));
  await writeFile(join(dir, 'gen-999.json'), JSON.stringify({ template: 'mmr-gap-too-short', verdicts: 'none' }));
  await expect(readExpected('gen-999', dir)).rejects.toThrow(/gen-999\.json/);
});

// PR B verification, step 3: a file that isn't JSON at all fails naming itself too.
test('an expected file with a JSON syntax error is refused, naming it', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'expected-'));
  await writeFile(join(dir, 'gen-998.json'), '{\n');
  await expect(readExpected('gen-998', dir)).rejects.toThrow(/gen-998\.json/);
});

// PR B code review, finding 1: a verdict with both a fixed status and an accepted set could let the scorer read the set
// and hide a critical error, so the boundary refuses it and returns only what it checked.
test('an expected verdict carrying both a status and an accepted set is refused, naming its file', async () => {
  const file = JSON.parse(await readFile('data/expected/generated/gen-001.json', 'utf8')) as { verdicts: Record<string, unknown>[] };
  file.verdicts[0] = { ...file.verdicts[0], accepted: ['does_not_count'] };
  const dir = await mkdtemp(join(tmpdir(), 'expected-'));
  await writeFile(join(dir, 'gen-001.json'), JSON.stringify(file));
  await expect(readExpected('gen-001', dir)).rejects.toThrow(/gen-001\.json/);
});

// Spec 010 checks 5-7: the committed table is a fresh run's bytes, names its rows as decided, and invents nothing.
let fresh = '';
beforeAll(async () => {
  fresh = await renderResults();
}, 60_000);

test('the committed evals/results.md equals a fresh run, compared before anything is written', async () => {
  const committed = await readFile('evals/results.md', 'utf8');
  expect(fresh).toBe(committed);
});

test('the table names its rows as decided, says they do not compare, and reports no time or cost it did not measure', () => {
  for (const row of [
    '| Variant 1: rules on a structured record built from the synthetic ground truth |',
    '| Code-read assessment (no model) |',
    '| Full system (variant 3), small tier, $0.10 / $0.50 per million tokens list price |',
    '| Variant 2: extraction and reconciliation, no investigation policies |',
  ])
    expect(fresh).toContain(row);
  expect(fresh).toContain(
    'Variant 1 reads a perfect structured record and the code-read assessment reads the corrupted booklets; their targets differ, so this table does not show a performance gain.',
  );
  expect(fresh).toContain('| Model calls | 0 | 0 | 961 | not run |');
  expect(fresh).toMatch(/^\| Tokens in \/ out \| 0 \/ 0 \| 0 \/ 0 \| [\d,]+ \/ [\d,]+ \| not run \|$/m);
  expect(fresh).toContain(
    '| Processing time | not measured | not measured | median 7.6 s, 90th percentile 11.5 s per case, measured once at recording | not run |',
  );
  expect(fresh).toMatch(/^\| Cost \| not measured \| not measured \| \$\d+\.\d{2} in all, list-price estimate \| not run \|$/m);
  expect(fresh.endsWith('\n') && !fresh.endsWith('\n\n')).toBe(true);
});

// PR B code review, finding 3: the verdict totals are not independent rule examples or returned verdicts, and say so.
test('beside the totals, the table says how many templates the cases reuse and how pairs and unsupported entries are counted', () => {
  expect(fresh).toContain('The 300 cases reuse 14 templates, so their verdict items are not independent rule examples.');
  expect(fresh).toContain('A duplicate pair is one item per antigen, scored jointly, not two line items.');
  expect(fresh).toContain('An entry correctly left unsupported is credited for each antigen its line is labelled with, though it returns no antigen verdict.');
});

// PR B verification, step 4: an escalated case returns nothing to mismatch, so the list says whose mismatches it holds.
test('each row lists its mismatches among assessed cases, never "failures" over every case', () => {
  expect(fresh.match(/^### Mismatches among assessed cases \(\d+\)$/gm)).toHaveLength(3);
  expect(fresh).not.toMatch(/^### Failures/m);
});

// PR B verification, step 4: variant 1's record is built from ground truth, so the table claims nothing about data entry.
test('variant 1 is described by how its record is built, with no claim about a person keying it', () => {
  expect(fresh).not.toMatch(/keyed|by a person/);
});

// PR B verification, step 4: byte equality with a fresh run says nothing about how the committed copy was made.
test('the opening says a test checks the file equals a fresh run, and claims no more', () => {
  expect(fresh).toContain('A test checks that this file equals a fresh run.');
  expect(fresh).not.toContain('edited by hand');
});

// Spec 012 check 7: the full-system row always replays. Live settings in the environment change nothing, and a missing
// recording fails the row; it is never shown as not run.
test('with live settings present, a case with no recording fails the full-system row', async () => {
  vi.stubEnv('DOSE_DESK_MODE', 'live');
  vi.stubEnv('DOSE_DESK_API_KEY', 'probe-key');
  vi.stubEnv('DOSE_DESK_BASE_URL', 'https://model.invalid/v1');
  vi.stubEnv('DOSE_DESK_ENDPOINT_MODEL', 'probe-model');
  try {
    await expect(fullSystem('gen-001', await mkdtemp(join(tmpdir(), 'recordings-')))).rejects.toThrow(/No recording/);
  } finally {
    vi.unstubAllEnvs();
  }
});

test('only variant 2 is listed as not run, with why', () => {
  const notRun = fresh.split('## Rows not run')[1]!.split('\n## ')[0]!;
  expect(notRun).toContain('Variant 2: extraction and reconciliation, no investigation policies');
  expect(notRun).not.toContain('Full system');
  expect(fresh).not.toContain('no model recordings');
});

// Spec 012 check 7: what the row shows is said beside it, escalations included.
test('the table says what the full-system row shows and how to read it', () => {
  expect(fresh).toContain('An assessed case can still need review');
  expect(fresh).toContain('The ten cases used to choose the tier are among the 300.');
  expect(fresh).toMatch(/historical/);
  expect(fresh).toMatch(/requestClarification/);
});

// Spec 019 check 2: a line naming a vaccine and a date that records no dose fools code alone, not the full system.
test('on the trap lines, code alone makes a critical error in every case and the full system none', async () => {
  const { code, model } = await trapRows();
  expect(code.map(({ id }) => id)).toEqual(['trap-appointment', 'trap-in-error', 'trap-not-given']);
  for (const { id, score: one } of code) expect(one.critical.length, id).toBeGreaterThan(0);
  expect(model.flatMap(({ score: one }) => one.critical)).toEqual([]);
});

// Spec 019 check 3: the results file shows both rows on each trap case, with the line that set the trap.
test('evals/results.md lists each trap case with its trap line and both outcomes', async () => {
  const section = (await readFile('evals/results.md', 'utf8')).split('## Trap lines\n')[1]!;
  expect(section).toBeDefined();
  expect(section).toContain('| Critical errors: cases (violations) | 3 (');
  for (const id of ['trap-appointment', 'trap-in-error', 'trap-not-given']) {
    const trapLine = (await readFile(`data/traps/${id}/booklet.txt`, 'utf8')).trimEnd().split('\n').at(-1)!;
    expect(section).toContain(`| ${id} | \`${trapLine}\` |`);
  }
});
