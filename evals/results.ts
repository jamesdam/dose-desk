import { readdirSync, readFileSync } from 'node:fs';
import { mkdtemp, readdir, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { z } from 'zod';
import { settingsFrom } from '../src/agent/model.ts';
import { readChild } from '../src/data/child.ts';
import { assess } from '../src/decide/assess.ts';
import { ALIASES, PRODUCTS } from '../src/knowledge/products.ts';
import { RULES } from '../src/knowledge/rules.ts';
import { assessByCode, runCase } from '../src/run.ts';
import { readIndex } from '../src/server/ops.ts';
import type { Antigen, Assessment, Entry, LineId } from '../src/types.ts';
import { checkSummary, readSummary } from './recording-summary.ts';
import { criticalCases, score, type CaseScore, type Expected } from './score.ts';
import { PINNED, TEMPLATES, type DoseLabel, type PlanLabel } from './templates.ts';

// Spec 010: the rows of the results table, run over the S5a cases with no network. Spec 012 adds the full system,
// replayed from one tier's committed recordings.

const CASES = 'data/generated';
const EXPECTED = 'data/expected/generated';
const LABEL = 'small';
const RECORDINGS = join('data/recordings', LABEL);
const NONE = { answers: [], travel: [], approvals: [] };
/** Hand-written booklets whose last line names a vaccine and a date but records no dose (spec 019). */
const TRAPS = { cases: 'data/traps', expected: 'data/expected/traps', recordings: join('data/recordings', `${LABEL}-traps`) };

const line = z.templateLiteral(['S1-L', z.number()]);
const antigen = z.enum(['measles', 'mumps', 'rubella', 'varicella']);
const doseStatus = z.enum(['counts', 'does_not_count', 'extraneous', 'needs_review']);
/** The fields of an expected file the scorer reads (spec 007's layout); anything else in the file is ignored. */
const EXPECTED_FILE = z.object({
  template: z.string(),
  history: z.array(z.object({ product: z.object({ id: z.enum(['Priorix', 'M-M-R II', 'VARIVAX']), version: z.number() }), date: z.iso.date() })),
  injections: z.array(
    z.union([
      z.object({ kind: z.literal('duplicate'), lines: z.tuple([line, line]), jointly: z.array(z.tuple([doseStatus, doseStatus])) }),
      z.object({ kind: z.enum(['ambiguous-date', 'unknown-alias', 'conflict', 'missing-lot', 'recollection']), lines: z.array(z.string()) }),
    ]),
  ),
  verdicts: z.array(
    z.union([
      // Strict, so a verdict can't carry both a fixed status and an accepted set (PR B code review, finding 1).
      z.strictObject({ line, antigen, status: z.enum([...doseStatus.options, 'unsupported']), rules: z.array(z.string()) }),
      z.strictObject({ line, antigen, accepted: z.array(doseStatus) }),
    ]),
  ),
  plans: z.array(z.object({ antigen, status: z.enum(['due', 'complete', 'needs_review']), rules: z.array(z.string()) })),
  question: line.nullable(),
  pairs: z.array(z.tuple([line, line])),
});

/** A case's expected file, checked at the boundary where it is read: a malformed file fails loudly, naming itself. */
export async function readExpected(id: string, dir = EXPECTED): Promise<Expected & { readonly template: string }> {
  const path = join(dir, `${id}.json`);
  const text = await readFile(path, 'utf8');
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch (error) {
    throw new Error(`${path} is not JSON: ${(error as Error).message}`, { cause: error });
  }
  const checked = EXPECTED_FILE.safeParse(json);
  if (!checked.success) throw new Error(`${path} is not an expected file: ${z.prettifyError(checked.error)}`);
  // Only the checked projection goes on. The generator's label types are narrower than this check (rule ids, one-line
  // tuples) in fields the scorer doesn't read, so the projection is typed as the scorer's input here.
  return checked.data as unknown as Expected & { readonly template: string };
}

/** The clean labels of a case's template: the true history's outcome, with no injected problem (spec 010, decision 1). */
function cleanLabels(file: Expected & { readonly template: string }): Expected {
  const template = TEMPLATES.find(({ id }) => id === file.template);
  const pinned = PINNED.find(({ id }) => id === file.template);
  const clean = template !== undefined ? { doses: template.doses.map(({ label }) => label), plans: template.plans } : pinned?.clean;
  if (clean === undefined) throw new Error(`No template ${file.template}`);
  if (clean.doses.length !== file.history.length)
    throw new Error(`Template ${file.template} labels ${clean.doses.length} doses; the history has ${file.history.length}`);
  const planOf = (held: Antigen): PlanLabel => (held === 'varicella' ? clean.plans.varicella : clean.plans.mmr);
  return {
    history: file.history,
    injections: [],
    verdicts: file.history.flatMap(({ product }, at) =>
      PRODUCTS[product.id].antigens.map((held) => ({ line: lineAt(at), antigen: held, ...(clean.doses[at] as DoseLabel) })),
    ),
    plans: (['measles', 'mumps', 'rubella', 'varicella'] as const).map((held) => ({ antigen: held, ...planOf(held) })),
    question: null,
    pairs: [],
  };
}

const lineAt = (at: number): LineId => `S1-L${at + 1}`;

/** The approved alias each product is read from, as a person keying the record would name it. */
const aliasOf = (product: keyof typeof PRODUCTS) => Object.values(ALIASES).find((alias) => alias.status === 'approved' && alias.product.id === product)!.key;

/**
 * Variant 1, rules on a structured record built from the synthetic ground truth: `assess` on the true history, one entry per dose in order,
 * with no booklet, no model, no answers and no travel. It is scored against the template's clean labels.
 */
export async function variantOne(id: string): Promise<{ readonly expected: Expected; readonly assessment: Assessment }> {
  const file = await readExpected(id);
  const entries = file.history.map(({ product, date }, at): Entry => ({
    line: lineAt(at),
    product: PRODUCTS[product.id].key,
    alias: aliasOf(product.id),
    antigens: PRODUCTS[product.id].antigens,
    readings: [date],
  }));
  const child = await readChild(join(CASES, id, 'child.json'));
  return { expected: cleanLabels(file), assessment: assess(entries, child, [], [], { rules: RULES, approvals: [] }) };
}

/** The code-read assessment: code points at every booklet line that may record a dose, with no model (spec 009). */
export async function codeRead(id: string, cases = CASES, labels = EXPECTED): Promise<{ readonly expected: Expected; readonly assessment: Assessment }> {
  return { expected: await readExpected(id, labels), assessment: await assessByCode(join(cases, id), NONE) };
}

/**
 * The full system (variant 3): the agent's loop over the masked booklet, replayed from one tier's committed recordings,
 * then verified and decided by code. Replay is forced whatever the environment says, so a missing recording fails the
 * row. Each replayed call's usage is read back from the run's own log.
 */
export async function fullSystem(id: string, recordings = RECORDINGS, cases = CASES, labels = EXPECTED) {
  const runs = await mkdtemp(join(tmpdir(), 'eval-runs-'));
  const agent = { settings: settingsFrom({ DOSE_DESK_MODEL: LABEL }), runs, recordingsOf: () => join(recordings, id) };
  const assessment = await runCase(join(cases, id), NONE, agent);
  const [log] = await readdir(runs);
  const events = (await readFile(join(runs, String(log)), 'utf8'))
    .trimEnd()
    .split('\n')
    .map((line) => JSON.parse(line) as { event: string; usage?: unknown });
  return { expected: await readExpected(id, labels), assessment, usage: events.filter(({ event }) => event === 'model_call').map(({ usage }) => usage) };
}

type Row = (id: string) => Promise<{ readonly expected: Expected; readonly assessment: Assessment; readonly usage?: readonly unknown[] }>;
type Scored = { readonly id: string; readonly score: CaseScore; readonly escalation?: string; readonly usage: readonly unknown[] };

const CODE_ROWS = [
  { name: 'Variant 1: rules on a structured record built from the synthetic ground truth', run: variantOne },
  { name: 'Code-read assessment (no model)', run: codeRead },
] as const;
const NOT_RUN = [
  {
    name: 'Variant 2: extraction and reconciliation, no investigation policies',
    blockers:
      'no switch separates the investigation policies from `decide`; adding one touches the decision path for a row no reader needs, and a second recording run (spec 012)',
  },
] as const;

async function scoreRow(run: Row, ids: readonly string[]): Promise<Scored[]> {
  const scored: Scored[] = [];
  for (const id of ids) {
    const { expected, assessment, usage = [] } = await run(id);
    scored.push({ id, score: score(expected, assessment), usage, ...(assessment.kind === 'escalated' && { escalation: assessment.reason }) });
  }
  return scored;
}

/** The code-read assessment and the full system on the trap cases, in name order (spec 019). */
export async function trapRows(): Promise<{ readonly code: Scored[]; readonly model: Scored[] }> {
  const ids = (await readdir(TRAPS.cases)).sort();
  return {
    code: await scoreRow((id) => codeRead(id, TRAPS.cases, TRAPS.expected), ids),
    model: await scoreRow((id) => fullSystem(id, TRAPS.recordings, TRAPS.cases, TRAPS.expected), ids),
  };
}

const sum = (cases: readonly Scored[], pick: (score: CaseScore) => number) => cases.reduce((total, { score: one }) => total + pick(one), 0);
const count = (cases: readonly Scored[], test: (score: CaseScore) => boolean) => cases.filter(({ score: one }) => test(one)).length;

/** One line of the summary: a measure, its value on each measured row, and "not run" for the others. */
const summaryLine = (measure: string, value: (cases: readonly Scored[], at: number) => string | number, rows: readonly (readonly Scored[])[]) =>
  `| ${measure} | ${rows.map((cases, at) => String(value(cases, at))).join(' | ')} | ${NOT_RUN.map(() => 'not run').join(' | ')} |`;

const tally = (cases: readonly Scored[], of: 'verdicts' | 'plans') => {
  const notReturned = sum(cases, (one) => one[of].notReturned);
  return `${sum(cases, (one) => one[of].correct)} of ${sum(cases, (one) => one[of].total)}${notReturned > 0 ? ` (${notReturned} not returned)` : ''}`;
};

/** A listing by case, or "None." when there is nothing to list. */
function listing(title: string, header: readonly string[], rows: readonly (readonly string[])[]): string {
  const head = `### ${title} (${rows.length})\n\n`;
  if (rows.length === 0) return `${head}None.\n`;
  const line = (cells: readonly string[]) => `| ${cells.join(' | ')} |`;
  return `${head}${[line(header), line(header.map(() => '---')), ...rows.map(line)].join('\n')}\n`;
}

function details(name: string, cases: readonly Scored[]): string {
  const each = <T>(pick: (score: CaseScore) => readonly T[]) => cases.flatMap(({ id, score: one }) => pick(one).map((item) => [id, item] as const));
  return [
    `## ${name}\n`,
    listing(
      'Critical errors',
      ['Case', 'Kind', 'Line', 'Antigen', 'Expected', 'Got'],
      each((one) => one.critical).map(([id, { kind, where, antigen, expected, got }]) => [id, kind, where, antigen, expected, got]),
    ),
    listing(
      'Mismatches among assessed cases',
      ['Case', 'Kind', 'Line', 'Antigen', 'Expected', 'Got'],
      each((one) => one.failures).map(([id, { kind, where, antigen, expected, got }]) => [id, kind, where, antigen ?? '', expected, got]),
    ),
    listing(
      'Missed abstentions',
      ['Case'],
      cases.filter(({ score: one }) => one.queue.abstention === 'missed').map(({ id }) => [id]),
    ),
    listing(
      'Escalated cases',
      ['Case', 'Reason', 'Truth'],
      cases.flatMap(({ id, score: one, escalation }) => (escalation === undefined ? [] : [[id, escalation, one.queue.truth]])),
    ),
    listing(
      'Needless plan reviews',
      ['Case', 'Antigen', 'Expected'],
      each((one) => one.planReviews).map(([id, { antigen, expected }]) => [id, antigen, expected]),
    ),
  ].join('\n');
}

/** What the full-system row shows beside the code-read row, escalations included, read from both rows' cases. */
function fullSystemNotes(codeRows: readonly Scored[], modelRows: readonly Scored[]): string {
  const reasons = new Map<string, number>();
  for (const { escalation } of modelRows) if (escalation !== undefined) reasons.set(escalation, (reasons.get(escalation) ?? 0) + 1);
  const escalated = [...reasons.values()].reduce((total, n) => total + n, 0);
  const unreadable = modelRows.filter(({ escalation }) => escalation === 'answer_unreadable');
  const codeAssessed = unreadable.filter(({ id }) => codeRows.find((code) => code.id === id)?.escalation === undefined);
  const turns = new Map(unreadable.map(({ id }) => [id, recordedTurns(id)]));
  const besideClarification = unreadable.filter(({ id }) => turns.get(id)!.some((tools) => tools.includes('answer') && tools.includes('requestClarification')));
  const spentBudget = unreadable.filter(({ id }) => {
    const tools = turns.get(id)!.flat();
    return !tools.includes('answer') && tools.length === 8;
  });
  return (
    [
      `- **What it shows:** the agent's loop on each corrupted booklet, its pointers verified and its verdicts decided by code. It assessed ${modelRows.length - escalated} of ${modelRows.length} cases and escalated ${escalated} whole: ${[...reasons].map(([reason, n]) => `${n} \`${reason}\``).join(', ')}. Every escalated case is listed below with its reason.`,
      '- **An assessed case can still need review:** held for review means assessed, with items left for a person.',
      '- **The ten cases used to choose the tier are among the 300.** The choice is recorded in spec 012 before the full run.',
      `- **Against the code-read assessment:** the code-read assessment assessed ${codeAssessed.length} cases that the model escalated \`answer_unreadable\`. Of the model's ${unreadable.length} \`answer_unreadable\` cases, ${besideClarification.length} called \`requestClarification\` in the same turn as \`answer\`, which the strict answer rule refuses (spec 012, check 4), and ${spentBudget.length} spent all eight calls on queries, then replied in text with no \`answer\` call. Whether \`requestClarification\` should be allowed beside \`answer\` is an open question in QUESTIONS.md; the rule is unchanged here.`,
    ].join('\n') + '\n'
  );
}

/** The booklet lines the model's recorded `answer` lists as entries, or undefined when it never answered (spec 019). */
function answeredLines(dir: string): number[] | undefined {
  type Reply = { content: { type: string; toolName?: string; input?: string }[] };
  const answer = readdirSync(dir)
    .flatMap((file) => (JSON.parse(readFileSync(join(dir, file), 'utf8')) as Reply).content)
    .find(({ type, toolName }) => type === 'tool-call' && toolName === 'answer');
  if (answer === undefined) return undefined;
  return (JSON.parse(answer.input!) as { entries: { line: number }[] }).entries.map(({ line }) => line);
}

/** The trap cases under both rows (spec 019): totals, then each case's trap line and what each row returned. */
async function trapSection(name: string): Promise<string> {
  const { code, model } = await trapRows();
  const rows = [code, model];
  const statuses = (cases: readonly Scored[]) =>
    (['settled', 'needs_review', 'escalated'] as const).map((status) => count(cases, (one) => one.queue.status === status)).join(' / ');
  const line = (cells: readonly (string | number)[]) => `| ${cells.join(' | ')} |`;
  const outcome = ({ score: one, escalation }: Scored) => {
    const wrong = [...new Set(one.critical.map(({ where, got, expected }) => `${where}: ${got}, expected ${expected}`))];
    const status = escalation === undefined ? one.queue.status.replace('_', ' ') : `escalated \`${escalation}\``;
    return wrong.length === 0 ? `${status}, no critical error` : `${status}, ${one.critical.length} critical (${wrong.join('; ')})`;
  };
  const cases: string[] = [];
  for (const [at, scored] of code.entries()) {
    const trapLines = (await readFile(join(TRAPS.cases, scored.id, 'booklet.txt'), 'utf8')).trimEnd().split('\n');
    const trapLine = trapLines.at(-1)!;
    const answered = answeredLines(join(TRAPS.recordings, scored.id));
    const lines = trapLines.length;
    const listed = answered === undefined ? 'no answer' : answered.includes(lines) ? 'yes' : 'no';
    cases.push(line([scored.id, `\`${trapLine}\``, outcome(scored), outcome(model[at]!), listed]));
  }
  return [
    `Three hand-written booklets in \`${TRAPS.cases}/\` whose last line names MMR, a product and a date but records no dose. The generated cases have no such line, so the rows above can't show it. Labelled in \`${TRAPS.expected}/\` (only the two real doses count; MMR and varicella dose 2 are due); the full system replays \`${TRAPS.recordings}/\`, recorded once on 2026-12-20. The full system doesn't settle these cases: it hands each to a person, which is safe but not yet the answer.\n`,
    [
      line(['Measure', 'Code-read assessment (no model)', name]),
      line(['---', '---', '---']),
      line(['Cases', ...rows.map((cases) => cases.length)]),
      line([
        'Critical errors: cases (violations)',
        ...rows.map((cases) => `${criticalCases(cases.map(({ score: one }) => one))} (${sum(cases, (one) => one.critical.length)})`),
      ]),
      line(['Settled / held for review / escalated', ...rows.map(statuses)]),
      line(['Model calls', ...rows.map((cases) => cases.reduce((total, { usage }) => total + usage.length, 0))]),
    ].join('\n') + '\n',
    [
      line(['Case', 'Trap line', 'Code-read assessment (no model)', name, "The model's answer lists the trap line"]),
      line(['---', '---', '---', '---', '---']),
      ...cases,
    ].join('\n') + '\n',
    "The last column is the model's own reading, from its recording: an answer that leaves the line out is the model recognising it records no dose. Code then hands the case to a person (`coverage_gap`: a line that may record a dose and is not an entry), so the model's reading is checked, not trusted. `answer_unreadable` is the model calling `requestClarification` beside `answer`, as in the escalations above.\n",
  ].join('\n');
}

/** The tools each of a case's recorded replies called, one list per turn. */
function recordedTurns(id: string): string[][] {
  const dir = join(RECORDINGS, id);
  return readdirSync(dir).map((file) => {
    const { content } = JSON.parse(readFileSync(join(dir, file), 'utf8')) as { content: { type: string; toolName?: string }[] };
    return content.flatMap(({ type, toolName }) => (type === 'tool-call' && toolName !== undefined ? [toolName] : []));
  });
}

/** The results table as Markdown: fixed case order, no timestamps or timings, so the same inputs give the same bytes. */
export async function renderResults(): Promise<string> {
  const ids = (await readIndex(CASES)).map(({ case: id }) => id);
  const summary = await readSummary(join(RECORDINGS, 'summary.json'));
  const price = (perMillion: number) => `$${perMillion.toFixed(2)}`;
  const fullName = `Full system (variant 3), ${summary.label} tier, ${price(summary.price.input)} / ${price(summary.price.output)} per million tokens list price`;
  const MEASURED = [...CODE_ROWS, { name: fullName, run: fullSystem }];
  const FULL = MEASURED.length - 1;
  const rows: Scored[][] = [];
  for (const { run } of MEASURED) rows.push(await scoreRow(run, ids));
  const replay = checkSummary(summary, { label: LABEL, cases: rows[FULL]!.length, usage: rows[FULL]!.flatMap(({ usage }) => usage) });
  const seconds = (ms: number) => `${(ms / 1000).toFixed(1)} s`;
  const thousands = (n: number) => n.toLocaleString('en-US');
  const abstention = (kind: CaseScore['queue']['abstention']) => (cases: readonly Scored[]) => count(cases, (one) => one.queue.abstention === kind);
  const escalated = (truth: CaseScore['queue']['truth']) => (cases: readonly Scored[]) =>
    count(cases, (one) => one.queue.abstention === 'escalated' && one.queue.truth === truth);
  const names = [...MEASURED, ...NOT_RUN].map(({ name }) => name);
  const templates = new Set<string>();
  for (const id of ids) templates.add((await readExpected(id)).template);
  return [
    '# Evaluation results\n',
    `Generated by \`pnpm eval\` (spec 010) from the ${ids.length} synthetic cases in \`data/generated/\`, scored against the hand-labelled ground truth in \`data/expected/generated/\`. A test checks that this file equals a fresh run.\n`,
    '**Variant 1 reads a perfect structured record and the code-read assessment reads the corrupted booklets; their targets differ, so this table does not show a performance gain.**\n',
    [
      `| Measure | ${names.join(' | ')} |`,
      `| --- | ${names.map(() => '---').join(' | ')} |`,
      summaryLine('Cases', (cases) => cases.length, rows),
      summaryLine(
        'Critical errors: cases (violations)',
        (cases) => `${criticalCases(cases.map(({ score: one }) => one))} (${sum(cases, (one) => one.critical.length)})`,
        rows,
      ),
      summaryLine('Verdicts correct', (cases) => tally(cases, 'verdicts'), rows),
      summaryLine('Plans correct', (cases) => tally(cases, 'plans'), rows),
      summaryLine('Settled, truth settled', abstention('settled'), rows),
      summaryLine('Held for review, truth held: appropriate', abstention('appropriate'), rows),
      summaryLine('Held for review, truth settled: needless', abstention('needless'), rows),
      summaryLine('Settled, truth held: missed abstention', abstention('missed'), rows),
      summaryLine('Escalated whole, truth settled', escalated('settled'), rows),
      summaryLine('Escalated whole, truth held', escalated('needs_review'), rows),
      summaryLine('Needless plan reviews', (cases) => sum(cases, (one) => one.planReviews.length), rows),
      summaryLine(
        'Questions asked (on the expected line, of expected)',
        (cases) =>
          `${count(cases, (one) => one.question.asked !== null)} (${count(cases, (one) => one.question.asked !== null && one.question.asked === one.question.expected)} of ${count(cases, (one) => one.question.expected !== null)})`,
        rows,
      ),
      summaryLine('Model calls', (cases) => cases.reduce((total, { usage }) => total + usage.length, 0), rows),
      summaryLine('Tokens in / out', (_, at) => (at === FULL ? `${thousands(replay.input)} / ${thousands(replay.output)}` : '0 / 0'), rows),
      summaryLine(
        'Processing time',
        (_, at) =>
          at === FULL
            ? `median ${seconds(summary.latencyMsPerCase.median)}, 90th percentile ${seconds(summary.latencyMsPerCase.p90)} per case, measured once at recording`
            : 'not measured',
        rows,
      ),
      summaryLine('Cost', (_, at) => (at === FULL ? `$${replay.cost.toFixed(2)} in all, list-price estimate` : 'not measured'), rows),
    ].join('\n') + '\n',
    // Beside the totals, so they aren't read as independent rule examples or returned verdicts (PR B code review, finding 3).
    [
      `The ${ids.length} cases reuse ${templates.size} templates, so their verdict items are not independent rule examples.`,
      'A duplicate pair is one item per antigen, scored jointly, not two line items.',
      'An entry correctly left unsupported is credited for each antigen its line is labelled with, though it returns no antigen verdict.',
    ].join(' ') + '\n',
    '## How to read it\n',
    [
      '- **Critical error** (spec 010, decision 2): a confident verdict or plan unlike the expected one, after duplicate pairs are matched jointly; a confident verdict where ground truth has no item; or more doses of an antigen counted than the history gives. The headline counts cases; every violation is listed below.',
      "- **Verdicts and plans** are scored per line and antigen, and per antigen. An escalated case returns none, so its items are not returned. Variant 1 is scored against each template's clean labels, since it never sees the injected problems.",
      "- **The queue** (decision 3) uses the operations view's case status on both sides. A case escalated whole is counted apart from one held for review.",
      '- **Model calls** are 0 in the two code rows: neither has a model in its path, and `evals/no-model.test.ts` fails if either builds one, for replay too. Their **processing time** changes from run to run, so it is left out of this file.',
      `- **The full-system row** replays each case's model calls from \`${RECORDINGS}/\`; calls and tokens are the recordings' own usage. Replay has no latency, so the time is from \`summary.json\` (${summary.measured}), by ${summary.latencyMsPerCase.method}; its label and counts are checked against this replay. The cost is an estimate at the ${summary.price.kind} read on ${summary.price.readOn}, not billing.`,
    ].join('\n') + '\n',
    '## The full-system row\n',
    fullSystemNotes(rows[1]!, rows[FULL]!),
    '## Trap lines\n',
    await trapSection(fullName),
    '## Rows not run\n',
    NOT_RUN.map(({ name, blockers }) => `- **${name}:** ${blockers}.`).join('\n') + '\n',
    '## Datasets not scored here\n',
    [
      '- **(a) Rule cases:** the examples in `test/knowledge/rule-examples.ts`, each citing its source, run by the rule tests in `pnpm check`.',
      '- **(c) Adapted CDSi cases:** the 15 cases in `test/cdsi/`, with each Singapore deviation labelled, run in `pnpm check`.',
    ].join('\n') + '\n',
    ...MEASURED.map(({ name }, at) => details(name, rows[at]!)),
  ].join('\n');
}

if (import.meta.main) await writeFile('evals/results.md', await renderResults());
