import { join } from 'node:path';
import { expect, test } from 'vitest';
import { qualityOf } from '../../src/data/quality.ts';
import type { Assessment, Entry, Plan, ProposedLink, ReadEntry } from '../../src/types.ts';
import { assessGenerated, dosePointerIds, generatedIds } from '../generated.ts';
import before from './duplicate-verdicts.json' with { type: 'json' };

// Spec 008 check 6: the conflict gap is closed on every S5a conflict case, and duplicates keep their verdicts.
/** Each duplicate case's verdicts, line, antigen and status, as the engine gave them before links existed. */
const BEFORE_LINKS: Readonly<Record<string, readonly (readonly string[])[]>> = before;
const POLICY = { id: 'possible-same-dose', version: 1 };
const MMR = ['measles', 'mumps', 'rubella'];
type Assessed = Assessment & { kind: 'assessed' };

async function pairsOf(kind: 'possibleConflicts' | 'possibleDuplicates') {
  const found: { id: string; pair: ProposedLink }[] = [];
  for (const id of await generatedIds()) for (const { lines } of (await qualityOf(join('data/generated', id)))[kind]) found.push({ id, pair: lines });
  return found;
}
async function assessed(id: string, edit?: (booklet: string) => string): Promise<Assessed> {
  const assessment = await assessGenerated(id, edit);
  if (assessment.kind !== 'assessed') throw new Error(`${id}: expected an assessment, got ${assessment.reason}`);
  return assessment;
}
/** The booklet with its clinic stamps removed: one recorder, so no conflict and no link. */
const unstamped = (booklet: string) => booklet.replace(/ *\([^()]*\) *$/gm, '');
const splitOf = (item: { splitBy?: readonly string[] }) => item.splitBy ?? [];

test('every S5a conflict holds both lines and its plan under the link, leaves the other plan be, and asks nothing', async () => {
  const conflicts = await pairsOf('possibleConflicts');
  expect(conflicts).toHaveLength(30);
  for (const { id, pair } of conflicts) {
    const link = `link:${pair[0]}~${pair[1]}`;
    const held = await assessed(id);
    const pairVerdicts = held.verdicts.filter((verdict) => pair.includes(verdict.line));
    expect(pairVerdicts.length, id).toBeGreaterThan(0);
    for (const verdict of pairVerdicts) {
      expect(verdict.status, `${id} ${verdict.line}`).toBe('needs_review');
      expect(splitOf(verdict as { splitBy?: string[] }), id).toContain(link);
      expect(verdict.because.rules, id).toContainEqual(POLICY);
    }
    const antigens = new Set(pairVerdicts.map((verdict) => verdict.antigen));
    for (const plan of held.plan.filter((candidate) => antigens.has(candidate.antigen))) {
      expect(plan.status, `${id} ${plan.antigen}`).toBe('needs_review');
      expect(splitOf(plan as { splitBy?: string[] }), id).toContain(link);
      expect(plan.because.rules, id).toContainEqual(POLICY);
    }
    expect(held.question, id).toBeUndefined();
    // The other vaccine's doses that P1 rejects from only one line of the pair, found from the booklet's own dates: those
    // and their plans are held by the link too (task 13).
    const entries = (await dosePointerIds(id)).map((line) => held.entries.find((entry) => entry.line === line)!);
    const [first, second] = pair.map((line) => entries.find((entry) => entry.line === line) as ReadEntry);
    const within = (from: ReadEntry, to: Entry) => {
      const days = (Date.parse(to.readings[0]) - Date.parse(from.readings[0]!)) / 86_400_000;
      return days > 0 && days < 28;
    };
    const exceptions = entries.filter(
      (entry): entry is ReadEntry =>
        'antigens' in entry && entry.antigens.join() !== first!.antigens.join() && within(first!, entry) !== within(second!, entry),
    );
    for (const entry of exceptions)
      for (const verdict of held.verdicts.filter((candidate) => candidate.line === entry.line)) {
        expect(verdict.status, `${id} ${entry.line}`).toBe('needs_review');
        expect(splitOf(verdict as { splitBy?: string[] }), id).toContain(link);
      }
    const excepted = new Set(exceptions.flatMap((entry) => entry.antigens));
    // Every other plan keeps its status, dose, date and lines; MMRV and R6's consent flag aren't offered while the pair's
    // plan is held.
    const before = await assessed(id, unstamped);
    for (const plan of held.plan.filter((candidate) => !antigens.has(candidate.antigen))) {
      if (excepted.has(plan.antigen)) {
        expect(plan.status, `${id} ${plan.antigen}`).toBe('needs_review');
        expect(splitOf(plan as { splitBy?: string[] }), id).toContain(link);
        continue;
      }
      const was = before.plan.find((candidate) => candidate.antigen === plan.antigen)!;
      const shape = ({ status, ...rest }: Plan) => ({ status, ...('dose' in rest && { dose: rest.dose, earliest: rest.earliest }) });
      expect(shape(plan), `${id} ${plan.antigen}`).toEqual(shape(was));
      // Its trace keeps its lines, and may add the pair's other line: P1's block can come from either line of the pair.
      expect(plan.because.lines, id).toEqual(expect.arrayContaining([...was.because.lines]));
      expect(
        plan.because.lines.filter((line) => !was.because.lines.includes(line) && !pair.includes(line)),
        id,
      ).toEqual([]);
      if (plan.status === 'due') {
        expect(plan.vaccines, id).not.toContain('MMRV');
        expect(
          plan.flags.map((flag) => flag.id),
          id,
        ).not.toContain('R6');
      }
    }
  }
});

test.each([
  ['gen-050', MMR, ['link:S1-L3~S1-L4']],
  ['gen-017', ['varicella'], ['rule:P4', 'link:S1-L3~S1-L4']],
])('%s holds its pair split by %s', async (id, antigens, splitBy) => {
  const held = await assessed(id);
  for (const line of ['S1-L3', 'S1-L4'])
    for (const antigen of antigens) {
      const verdict = held.verdicts.find((candidate) => candidate.line === line && candidate.antigen === antigen)!;
      expect(verdict.status).toBe('needs_review');
      expect(splitOf(verdict as { splitBy?: string[] })).toEqual(line === 'S1-L4' ? splitBy : ['link:S1-L3~S1-L4']);
    }
  expect(held.plan.filter((plan) => antigens.includes(plan.antigen)).map((plan) => [plan.status, splitOf(plan as { splitBy?: string[] })])).toEqual(
    antigens.map(() => ['needs_review', splitBy]),
  );
});

test('every S5a duplicate is proposed, and its verdicts are those the booklet gives with no link', async () => {
  const duplicates = await pairsOf('possibleDuplicates');
  expect(duplicates).toHaveLength(30);
  for (const { id, pair } of duplicates) {
    const assessment = await assessed(id);
    expect(assessment.proposedLinks, id).toContainEqual(pair);
    const dimensions = [...assessment.verdicts, ...assessment.plan].flatMap((item) => item.because.dimensions);
    expect(
      dimensions.filter((dimension) => dimension.startsWith('link:')),
      id,
    ).toEqual([]);
    // Every verdict is the one the engine gave before links existed (spec 008 PR A, commit 09c771f).
    expect(
      assessment.verdicts.map((verdict) => [verdict.line, verdict.antigen, verdict.status]),
      id,
    ).toEqual(BEFORE_LINKS[id]);
    // Spec 003: the later line of a same-day pair does not count, naming the other.
    const later = assessment.verdicts.filter((verdict) => verdict.line === pair[1] && verdict.status !== 'needs_review');
    for (const verdict of later) {
      expect(verdict.status, `${id} ${verdict.antigen}`).toBe('does_not_count');
      expect(verdict.because.lines, id).toContain(pair[0]);
    }
  }
});
