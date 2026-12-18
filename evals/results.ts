import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { z } from 'zod';
import { readChild } from '../src/data/child.ts';
import { assess } from '../src/decide/assess.ts';
import { ALIASES, PRODUCTS } from '../src/knowledge/products.ts';
import { RULES } from '../src/knowledge/rules.ts';
import { assessByCode } from '../src/run.ts';
import type { Antigen, Assessment, Entry, LineId } from '../src/types.ts';
import type { Expected } from './score.ts';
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
      z.object({ line, antigen, status: z.enum([...doseStatus.options, 'unsupported']), rules: z.array(z.string()) }),
      z.object({ line, antigen, accepted: z.array(doseStatus) }),
    ]),
  ),
  plans: z.array(z.object({ antigen, status: z.enum(['due', 'complete', 'needs_review']), rules: z.array(z.string()) })),
  question: line.nullable(),
  pairs: z.array(z.tuple([line, line])),
});

/** A case's expected file, checked at the boundary where it is read: a malformed file fails loudly, naming itself. */
export async function readExpected(id: string, dir = EXPECTED): Promise<Expected & { readonly template: string }> {
  const path = join(dir, `${id}.json`);
  const json: unknown = JSON.parse(await readFile(path, 'utf8'));
  const checked = EXPECTED_FILE.safeParse(json);
  if (!checked.success) throw new Error(`${path} is not an expected file: ${z.prettifyError(checked.error)}`);
  // The schema checks every field the scorer reads; the label's rule ids, which it doesn't read, keep their generated types.
  return json as Expected & { readonly template: string };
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
 * Variant 1, rules on a record keyed perfectly by a person: `assess` on the true history, one entry per dose in order,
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
