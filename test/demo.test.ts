import { cp, mkdtemp, readdir, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeAll, expect, test, vi } from 'vitest';
import { renderDemo } from '../src/demo.ts';

// Spec 011 check 2: the tour prints the three scenes from the assessments and the ops payload, and says what it replays.

let tour = '';
let runs = '';
// The tour reruns the 300 generated cases twice for scene 3, so it gets the 30 s every other rerun of the cases has.
beforeAll(async () => {
  runs = await mkdtemp(join(tmpdir(), 'demo-runs-'));
  tour = await renderDemo({ cases: 'data/cases', runs });
}, 30_000);

const scene = (n: number) => tour.slice(tour.indexOf(`Scene ${n}:`), n < 3 ? tour.indexOf(`Scene ${n + 1}:`) : undefined);
const REPLAYED = 'The model step is replayed from a hand-written model reply, not live model output: one replay per run, whose only call is the final answer.';

test('scene 1 prints routine-01: each line with its product and date, its antigens with status and rule, and the plan', () => {
  expect(scene(1)).toContain(
    [
      'S1-L3 Priorix, 14 Mar 2024',
      '  measles, mumps, rubella: ✓ Counts (R2)',
      'S1-L4 VARIVAX, 14 Mar 2024',
      '  varicella: ✓ Counts (R3)',
      'S1-L5 M-M-R II, 20 Jun 2024',
      '  measles, mumps, rubella: ✓ Counts (R2)',
      'Plan',
      '  measles, mumps, rubella: ✓ Complete (R2)',
      '  varicella: → Due, dose 2, from 14 Jun 2024 (R3, R5)',
    ].join('\n'),
  );
});

test("scene 2 prints hard-01's question and each reading's interval and outcome, then each answer's status and rule", () => {
  expect(scene(2)).toContain(
    [
      'S1-L4 Priorix, 4 Mar 2025 or 3 Apr 2025',
      '  measles, mumps, rubella: ? Needs review (R2)',
      "    read as 4 Mar 2025: 21 days after S1-L3, ⊘ Doesn't count",
      '    read as 3 Apr 2025: 51 days after S1-L3, ✓ Counts',
    ].join('\n'),
  );
  expect(scene(2)).toContain('Question, worded by code from the conflicting-date policy: Booklet line 4 reads 03/04/2025. Is it 4 March or 3 April?');
  expect(scene(2)).toContain(
    [
      "Answered 4 Mar 2025: S1-L4 measles, mumps, rubella: ⊘ Doesn't count (R2)",
      'Answered 3 Apr 2025: S1-L4 measles, mumps, rubella: ✓ Counts (R2)',
      "Answered I don't know: S1-L4 measles, mumps, rubella: ? Needs review (R2)",
    ].join('\n'),
  );
});

test('scene 3 prints the counts before and after the simulated approval, the cases moved, why cases are held and the time', () => {
  const ops = scene(3);
  expect(ops).toContain('20 clinics, 1 Nov 2026 to 30 Nov 2026');
  expect(ops).toContain('Before approval: ✓ Settled 125, ? Needs review 175, ↑ Escalated 0');
  expect(ops).toContain('  Product name awaiting approval: alias:MMR-II: 30');
  expect(ops).toContain('  Possible same dose, for a person to confirm: 60');
  expect(ops).toContain('Time, an assumption: ✓ Settled 5, ? Needs review 20, ↑ Escalated 30 minutes a case; 4125 minutes in all');
  expect(ops).toContain('Simulated approval by the medical lead: alias:MMR-II');
  expect(ops).toContain('After approval: ✓ Settled 155, ? Needs review 145, ↑ Escalated 0; 3675 minutes in all, from the same assumption');
  expect(ops).toContain('30 cases moved, ? Needs review → ✓ Settled:');
});

test('each scene says how it was read: scenes 1 and 2 replay a hand-written reply, scene 3 is read by code with no model', () => {
  expect(scene(1)).toContain(REPLAYED);
  expect(scene(2)).toContain(REPLAYED);
  expect(scene(3)).toContain('Every case is read by code, with no model. Model recordings of the generated cases are for the evaluation only.');
  expect(scene(3)).not.toContain('replayed');
});

// Spec 012 check 5: what the honesty line says is read from each run's log: one model call, its one tool call the answer.
test('each demo run made one replay, whose only call is the final answer', async () => {
  const files = await readdir(runs);
  expect(files.length).toBeGreaterThan(0);
  for (const file of files) {
    const events = (await readFile(join(runs, file), 'utf8'))
      .trimEnd()
      .split('\n')
      .map((line) => JSON.parse(line) as { event: string; tool?: string });
    expect(
      events.filter((line) => line.event === 'model_call'),
      file,
    ).toHaveLength(1);
    expect(
      events.filter((line) => line.event === 'tool_call').map((line) => line.tool),
      file,
    ).toEqual(['answer']);
  }
});

test('the tour ends pointing to the screen, where answers and the approval are changed live', () => {
  expect(tour.trimEnd().split('\n').at(-1)).toBe('Run pnpm ui to see the same scenes on screen, where answers and the approval are changed live.');
});

test.each(['routine-01', 'hard-01', 'lead-01'])("the tour prints masked text only: no value from %s's identity", async (id) => {
  const { name, id: number } = JSON.parse(await readFile(join('data/cases', id, 'identity.json'), 'utf8')) as { name: string; id: string };
  for (const value of [name, number, ...name.split(' ')]) expect(tour).not.toContain(value);
});

// Spec 011 check 3 (invariant 12): the tour always replays. An environment set for a live model changes nothing, and a
// missing recording fails instead of reaching for a model.
test('with a live mode and a key in the environment, the tour is the same', async () => {
  vi.stubEnv('DOSE_DESK_MODE', 'live');
  vi.stubEnv('DOSE_DESK_API_KEY', 'probe-key');
  vi.stubEnv('DOSE_DESK_BASE_URL', 'https://model.invalid/v1');
  try {
    expect(await renderDemo({ cases: 'data/cases', runs: await mkdtemp(join(tmpdir(), 'demo-runs-')) })).toBe(tour);
  } finally {
    vi.unstubAllEnvs();
  }
}, 30_000);

test('a demo case with no recording fails the tour', async () => {
  const cases = await mkdtemp(join(tmpdir(), 'demo-cases-'));
  await cp('data/cases', cases, { recursive: true });
  await rm(join(cases, 'hard-01', 'recordings'), { recursive: true });
  await expect(renderDemo({ cases, runs: await mkdtemp(join(tmpdir(), 'demo-runs-')) })).rejects.toThrow(/recording/i);
});

// Spec 011 check 4 (invariant 9): the committed transcript is a fresh run's bytes, compared before anything is written.
test('the committed docs/demo.txt equals a fresh run', async () => {
  expect(await readFile('docs/demo.txt', 'utf8')).toBe(tour);
});
