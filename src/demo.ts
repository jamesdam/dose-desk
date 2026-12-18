import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { AWAITING, REASONS, shown } from '../web/format.ts';
import { settingsFrom } from './agent/model.ts';
import type { Inputs } from './decide/inputs.ts';
import { inCase, runCase } from './run.ts';
import { opsPayload } from './server/ops.ts';
import type { ApprovalRecord, Assessment, CaseStatus, KnowledgeRef, OpsPayload } from './types.ts';

// Spec 011: the three scenes of SPEC.md as plain text. Every status, rule, date, interval and count printed comes from an
// assessment or the ops payload; this file only words them, with the screen's labels.

const REPLAYED = 'The model step is replayed from a hand-written model reply, not live model output: one replay per run, whose only call is the final answer.';
const GENERATED = 'data/generated';

// The demo approval of QUESTIONS.md ("Demo approval"). Its date is fixed so the tour never reads the clock, and never printed.
const APPROVAL: ApprovalRecord = {
  item: { id: 'alias:MMR-II', version: 1 },
  role: 'medical lead',
  basis: 'Same product as M-M-R II; synthetic sign-off',
  date: '2026-11-30',
  simulated: true,
};

const NONE: Inputs = { answers: [], travel: [], approvals: [] };
const rules = (refs: readonly KnowledgeRef[]) => refs.map((ref) => ref.id).join(', ');

/** Consecutive items with the same printed text, joined by antigen, so a three-antigen dose reads as one line. */
function byAntigen<Item extends { readonly antigen: string }>(items: readonly Item[], text: (item: Item) => string) {
  const groups: { antigens: string[]; text: string }[] = [];
  for (const item of items) {
    const last = groups.at(-1);
    if (last?.text === text(item)) last.antigens.push(item.antigen);
    else groups.push({ antigens: [item.antigen], text: text(item) });
  }
  return groups.map((group) => `${group.antigens.join(', ')}: ${group.text}`);
}

function assessed(assessment: Assessment) {
  if (assessment.kind !== 'assessed') throw new Error(`A demo case escalated: ${assessment.reason}`);
  return assessment;
}

/** Each entry with its antigens' verdicts, and each reading of a split dose with its interval and outcome. */
function verdicts(assessment: Extract<Assessment, { kind: 'assessed' }>) {
  return assessment.entries.flatMap((entry) => [
    `${entry.line} ${'product' in entry ? entry.product.id : shown('unsupported')}, ${entry.readings.map(shown).join(' or ')}`,
    ...byAntigen(
      assessment.verdicts.filter((verdict) => verdict.line === entry.line),
      (verdict) =>
        [
          `${shown(verdict.status)} (${rules(verdict.because.rules)})`,
          ...(verdict.status === 'needs_review'
            ? verdict.alternatives.map(
                (alternative) =>
                  `    read as ${shown(alternative.reading)}: ${alternative.intervals.map((interval) => `${interval.days} days after ${interval.from}`).join(', ')}, ${alternative.outcomes.map(shown).join(' or ')}`,
              )
            : []),
        ].join('\n'),
    ).map((line) => `  ${line}`),
  ]);
}

function plan(assessment: Extract<Assessment, { kind: 'assessed' }>) {
  return [
    'Plan',
    ...byAntigen(assessment.plan, (next) =>
      next.status === 'due'
        ? `${shown('due')}, dose ${next.dose}, from ${shown(next.earliest)} (${rules(next.because.rules)})`
        : `${shown(next.status)} (${rules(next.because.rules)})`,
    ).map((line) => `  ${line}`),
  ];
}

const totals = (payload: OpsPayload) =>
  (Object.keys(payload.totals) as CaseStatus[]).map((status) => `${shown(status)} ${payload.totals[status].count}`).join(', ');

function operations(before: OpsPayload, after: OpsPayload) {
  const { assumptions } = before.time;
  return [
    `${before.clinics} clinics, ${shown(before.period.from)} to ${shown(before.period.to)}`,
    'Every case is read by code, with no model. Model recordings of the generated cases are for the evaluation only.',
    `Before approval: ${totals(before)}`,
    'Why cases are held:',
    ...before.held.map((held) => `  ${held.reason === 'awaiting_approval' ? `${AWAITING[held.kind]} ${held.item.id}` : REASONS[held.reason]}: ${held.count}`),
    `Time, an assumption: ${assumptions.map(({ status, minutes }) => `${shown(status)} ${minutes}`).join(', ')} minutes a case; ${before.time.total.minutes} minutes in all`,
    `Simulated approval by the ${APPROVAL.role}: ${APPROVAL.item.id}, "${APPROVAL.basis}"`,
    `After approval: ${totals(after)}; ${after.time.total.minutes} minutes in all, from the same assumption`,
    `${after.changes.count} cases moved, ${[...new Set(after.changes.cases.map((change) => `${shown(change.before)} → ${shown(change.after)}`))].join(', ')}:`,
    ...Array.from(
      { length: Math.ceil(after.changes.cases.length / 10) },
      (_, row) =>
        `  ${after.changes.cases
          .slice(row * 10, row * 10 + 10)
          .map((change) => change.case)
          .join(' ')}`,
    ),
  ];
}

/** The tour: routine-01, hard-01 unanswered and with each answer, then the operations view before and after the approval. */
export async function renderDemo({ cases, runs }: { readonly cases: string; readonly runs: string }): Promise<string> {
  // Replay always, whatever the environment says, as the case screen does (invariant 12): the demo needs no key.
  const agent = { settings: settingsFrom({}), runs, recordingsOf: inCase };
  const routine = assessed(await runCase(join(cases, 'routine-01'), NONE, agent));
  const hard = assessed(await runCase(join(cases, 'hard-01'), NONE, agent));
  if (hard.question === undefined) throw new Error('hard-01 asks no question');
  const answered = [];
  for (const reading of hard.question.answers) {
    const line = hard.question.dimension.slice('date:'.length) as `S1-L${number}`;
    const answer = assessed(await runCase(join(cases, 'hard-01'), { ...NONE, answers: [{ line, reading }] }, agent));
    const text = byAntigen(
      answer.verdicts.filter((verdict) => verdict.line === line),
      (verdict) => `${shown(verdict.status)} (${rules(verdict.because.rules)})`,
    );
    answered.push(`Answered ${shown(reading)}: ${line} ${text.join('; ')}`);
  }
  const before = await opsPayload([], { cases: GENERATED });
  const after = await opsPayload([APPROVAL], { cases: GENERATED });
  return [
    'Dose Desk demo: the three scenes of SPEC.md, replayed with no key and no network.',
    '',
    'Scene 1: routine-01, a routine booklet',
    REPLAYED,
    ...verdicts(routine),
    ...plan(routine),
    '',
    'Scene 2: hard-01, a booklet date with two readings',
    REPLAYED,
    ...verdicts(hard),
    ...plan(hard),
    `Question, worded by code from the ${hard.question.policy.id} policy: ${hard.question.text}`,
    ...answered,
    'Each answer is decided again by code, on the same replayed reply.',
    '',
    'Scene 3: the operations view over the generated cases',
    ...operations(before, after),
    '',
    'Run pnpm ui to see the same scenes on screen, where answers and the approval are changed live.',
    '',
  ].join('\n');
}

if (import.meta.main) {
  const tour = await renderDemo({ cases: 'data/cases', runs: 'runs' });
  await writeFile('docs/demo.txt', tour);
  process.stdout.write(tour);
}
