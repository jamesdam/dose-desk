import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { z } from 'zod';
import { readChild } from '../src/data/child.ts';
import { assess } from '../src/decide/assess.ts';
import { ALIASES, PRODUCTS } from '../src/knowledge/products.ts';
import { RULES } from '../src/knowledge/rules.ts';
import { assessByCode } from '../src/run.ts';
import { readIndex } from '../src/server/ops.ts';
import type { Antigen, Assessment, Entry, LineId } from '../src/types.ts';
import { criticalCases, score, type CaseScore, type Expected } from './score.ts';
import { PINNED, TEMPLATES, type DoseLabel, type PlanLabel } from './templates.ts';

// Spec 010: the rows of the results table, run over the S5a cases with no model and no network.

const CASES = 'data/generated';
const EXPECTED = 'data/expected/generated';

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
export async function codeRead(id: string): Promise<{ readonly expected: Expected; readonly assessment: Assessment }> {
  return { expected: await readExpected(id), assessment: await assessByCode(join(CASES, id), { answers: [], travel: [], approvals: [] }) };
}

type Row = (id: string) => Promise<{ readonly expected: Expected; readonly assessment: Assessment }>;
type Scored = { readonly id: string; readonly score: CaseScore; readonly escalation?: string };

const MEASURED = [
  { name: 'Variant 1: rules on a structured record built from the synthetic ground truth', run: variantOne },
  { name: 'Code-read assessment (no model)', run: codeRead },
] as const;
const NOT_RUN = [
  {
    name: 'Variant 2: extraction and reconciliation, no investigation policies',
    blockers: 'no switch separates the investigation policies from `decide`, and the generated cases have no model recordings',
  },
  { name: 'Full system (variant 3)', blockers: 'the generated cases have no model recordings' },
] as const;

async function scoreRow(run: Row, ids: readonly string[]): Promise<Scored[]> {
  const scored: Scored[] = [];
  for (const id of ids) {
    const { expected, assessment } = await run(id);
    scored.push({ id, score: score(expected, assessment), ...(assessment.kind === 'escalated' && { escalation: assessment.reason }) });
  }
  return scored;
}

const sum = (cases: readonly Scored[], pick: (score: CaseScore) => number) => cases.reduce((total, { score: one }) => total + pick(one), 0);
const count = (cases: readonly Scored[], test: (score: CaseScore) => boolean) => cases.filter(({ score: one }) => test(one)).length;

/** One line of the summary: a measure, its value on each measured row, and "not run" for the others. */
const summaryLine = (measure: string, value: (cases: readonly Scored[]) => string | number, rows: readonly (readonly Scored[])[]) =>
  `| ${measure} | ${rows.map((cases) => String(value(cases))).join(' | ')} | ${NOT_RUN.map(() => 'not run').join(' | ')} |`;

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

/** The results table as Markdown: fixed case order, no timestamps or timings, so the same inputs give the same bytes. */
export async function renderResults(): Promise<string> {
  const ids = (await readIndex(CASES)).map(({ case: id }) => id);
  const rows: Scored[][] = [];
  for (const { run } of MEASURED) rows.push(await scoreRow(run, ids));
  const abstention = (kind: CaseScore['queue']['abstention']) => (cases: readonly Scored[]) => count(cases, (one) => one.queue.abstention === kind);
  const escalated = (truth: CaseScore['queue']['truth']) => (cases: readonly Scored[]) =>
    count(cases, (one) => one.queue.abstention === 'escalated' && one.queue.truth === truth);
  const names = [...MEASURED, ...NOT_RUN].map(({ name }) => name);
  const templates = new Set<string>();
  for (const id of ids) templates.add((await readExpected(id)).template);
  return [
    '# Evaluation results\n',
    `Generated by \`pnpm eval\` (spec 010) from the ${ids.length} synthetic cases in \`data/generated/\`, scored against the hand-labelled ground truth in \`data/expected/generated/\`. A test checks that this file equals a fresh run, so it is never edited by hand.\n`,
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
      summaryLine('Model calls', () => 0, rows),
      summaryLine('Processing time', () => 'not measured', rows),
      summaryLine('Cost', () => 'not measured', rows),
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
      '- **Model calls** are 0: neither measured row has a model in its path, and `evals/no-model.test.ts` fails if either builds one, for replay too. **Processing time** changes from run to run, so it is left out of this file. **Cost** in currency needs a sourced price per token.',
    ].join('\n') + '\n',
    '## Rows not run\n',
    NOT_RUN.map(
      ({ name, blockers }) =>
        `- **${name}:** ${blockers}. Recording the model once over these cases needs the project owner's key and spend (spec 010, decision 1b).`,
    ).join('\n') + '\n',
    '## Datasets not scored here\n',
    [
      '- **(a) Rule cases:** the examples in `test/knowledge/rule-examples.ts`, each citing its source, run by the rule tests in `pnpm check`.',
      '- **(c) Adapted CDSi cases:** the 15 cases in `test/cdsi/`, with each Singapore deviation labelled, run in `pnpm check`.',
    ].join('\n') + '\n',
    ...MEASURED.map(({ name }, at) => details(name, rows[at]!)),
  ].join('\n');
}

if (import.meta.main) await writeFile('evals/results.md', await renderResults());
