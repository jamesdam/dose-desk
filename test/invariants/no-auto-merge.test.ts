import { mkdtemp, readdir, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { qualityOf } from '../../src/data/quality.ts';
import { assessCase, hard01Copy } from '../cli.ts';
import { assessGenerated, dosePointerIds, generatedIds } from '../generated.ts';

const withDuplicates = async (possibleDuplicates: unknown, runs?: string) => {
  const copy = await hard01Copy();
  await copy.editRecording((recording) => {
    recording.possibleDuplicates = possibleDuplicates;
  });
  return assessCase('hard-01', copy.casesDir, [], runs).stdout;
};

// Spec 005 check 10 (invariant 5): a pair the final JSON names is listed under proposedLinks only when it is two
// different verified S1 entries, once, sorted; nothing is merged, so every other byte is the case's own.
test('a named pair of entries is proposed, sorted and once, and nothing else in the assessment changes', async () => {
  const stdout = await withDuplicates([
    ['S1-L4', 'S1-L3'],
    ['S1-L3', 'S1-L4'],
    ['S1-L3', 'S1-L3'],
    ['S1-L3', 'S1-L9'],
    ['S1-L2', 'S1-L3'],
    ['S2-L1', 'S1-L3'],
  ]);
  const { proposedLinks, ...rest } = JSON.parse(stdout) as Record<string, unknown>;
  expect(proposedLinks).toEqual([['S1-L3', 'S1-L4']]);
  expect(JSON.stringify(rest, null, 2) + '\n').toBe(assessCase('hard-01').stdout);
});

test('the order and repetition of named pairs do not change a byte', async () => {
  expect(await withDuplicates([['S1-L3', 'S1-L4']])).toBe(
    await withDuplicates([
      ['S1-L4', 'S1-L3'],
      ['S1-L4', 'S1-L3'],
    ]),
  );
});

// Review C-F3: a malformed list is an unreadable answer, decided at the final-answer boundary, and the run ends logged.
test('possible duplicates that are not pairs of line ids escalate answer_unreadable, with the run logged to its end', async () => {
  const runs = await mkdtemp(join(tmpdir(), 'runs-'));
  expect(JSON.parse(await withDuplicates([['S1-L3']], runs))).toEqual({ kind: 'escalated', reason: 'answer_unreadable', lines: [] });
  const [file] = await readdir(runs);
  const log = (await readFile(join(runs, String(file)), 'utf8')).trimEnd().split('\n');
  expect(JSON.parse(log.at(-1)!)).toMatchObject({ event: 'run_finished', assessment: { kind: 'escalated', reason: 'answer_unreadable' } });
});

// Review C-F4 (I5), superseded by spec 008 decision 3: the query tool's output never reaches the assessment. The run that
// called it prints the same bytes as the run that didn't, and the pair is proposed in both by the engine's detector.
test("the query tool's output never reaches the assessment, and the engine's detector proposes the pair", async () => {
  const sameDay = (text: string) => text.replace('MMR Priorix 03/04/2025', 'MMR M-M-R II 11 Feb 2025');
  const final = {
    entries: [
      { source: 'S1', line: 3, text: 'MMR Priorix 11 Feb 2025' },
      { source: 'S1', line: 4, text: 'MMR M-M-R II 11 Feb 2025' },
    ],
    narrative: 'Two MMR doses are recorded on the same day.',
  };
  const direct = await hard01Copy();
  await direct.editBooklet(sameDay);
  await direct.recordMissing(final);

  const queried = await hard01Copy();
  await queried.editBooklet(sameDay);
  await queried.recordMissing([{ toolName: 'findPossibleDuplicates', input: '{"lines":["S1-L3","S1-L4"]}' }]);
  await queried.recordMissing(final);
  const runs = await mkdtemp(join(tmpdir(), 'runs-'));
  const stdout = assessCase('hard-01', queried.casesDir, [], runs).stdout;

  const [file] = await readdir(runs);
  const calls = (await readFile(join(runs, String(file)), 'utf8'))
    .trimEnd()
    .split('\n')
    .map((line) => JSON.parse(line) as { event: string; tool?: string; output?: unknown })
    .filter((line) => line.event === 'tool_call');
  expect(calls).toEqual([
    expect.objectContaining({ tool: 'findPossibleDuplicates', output: [{ lines: ['S1-L3', 'S1-L4'], shared: ['2025-02-11'] }] }),
    expect.objectContaining({ tool: 'answer' }),
  ]);
  expect(JSON.parse(stdout)).toMatchObject({ kind: 'assessed', proposedLinks: [['S1-L3', 'S1-L4']] });
  expect(stdout).toBe(assessCase('hard-01', direct.casesDir).stdout);
});

// Spec 008 check 7 (invariant 5): every S5a case with a code-found pair keeps one entry per dose line and a verdict for
// both lines of every pair, and lists the pair under proposedLinks; nothing is merged.
test('no S5a pair is merged: each keeps its entries and verdicts, and is proposed', async () => {
  let pairs = 0;
  for (const id of await generatedIds()) {
    const { possibleDuplicates, possibleConflicts } = await qualityOf(join('data/generated', id));
    const found = [...possibleDuplicates, ...possibleConflicts].map(({ lines }) => lines);
    if (found.length === 0) continue;
    const assessment = await assessGenerated(id);
    if (assessment.kind !== 'assessed') throw new Error(`${id}: expected an assessment, got ${assessment.reason}`);
    // One entry per dose line: exactly the lines code pointed at, none dropped and none merged.
    expect(
      assessment.entries.map((entry) => entry.line),
      id,
    ).toEqual(await dosePointerIds(id));
    for (const pair of found) {
      pairs++;
      for (const line of pair)
        expect(
          assessment.verdicts.some((verdict) => verdict.line === line),
          `${id} ${line}`,
        ).toBe(true);
      expect(assessment.proposedLinks, id).toContainEqual(pair);
    }
  }
  expect(pairs).toBe(60);
});
