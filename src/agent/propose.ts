import { readFile } from 'node:fs/promises';
import { basename, join } from 'node:path';
import { generateText } from 'ai';
import { z } from 'zod';
import { mayRecordDose } from '../decide/verify.ts';
import { aliasesIn, CURATED_ALIASES, mentions, PRODUCTS, type ProductId } from '../knowledge/products.ts';
import { readIdentity, sourcesOf } from '../run.ts';
import type { Line } from '../types.ts';
import { runLog } from './log.ts';
import { modelFor, type Settings } from './model.ts';

const CATALOGUE = Object.values(PRODUCTS)
  .map((product) => `${product.key.id} (${product.antigens.join(', ')})`)
  .join(', ');

// Asked as a proposal for a person to review, not for certainty: asked "only if sure", the model declined plain
// misspellings (spec 017, plan).
const SYSTEM = [
  'You help a medical lead keep the product table used to read overseas childhood vaccination booklets.',
  `The table knows these products: ${CATALOGUE}.`,
  'You get one booklet line whose product name the table does not know.',
  'Propose, for the medical lead to review, whether the product written is most likely one of these products, for example a transliteration or misspelling of its brand name.',
  'A different product, another brand or one with other antigens, is not a match.',
  'Reply with JSON only: {"text": the brand name exactly as written, without antigen words, date or lot, "product": one of the table\'s product names or null, "reason": one sentence}.',
].join('\n');

const Reply = z.object({ text: z.string(), product: z.string().nullable(), reason: z.string() });

export type Checked =
  | { readonly kind: 'proposed'; readonly text: string; readonly product: ProductId; readonly reason: string }
  | { readonly kind: 'rejected'; readonly why: 'unreadable' | 'no_product' | 'not_in_catalogue' | 'existing_alias' | 'not_in_line' };

const isProduct = (id: string): id is ProductId => id in PRODUCTS;

/** The model's reply is a claim: code keeps it only if it names a catalogue product and a new name written in the line. */
export function checkProposal(reply: string, line: Line): Checked {
  let parsed: unknown;
  try {
    parsed = JSON.parse(reply.trim());
  } catch {
    return { kind: 'rejected', why: 'unreadable' };
  }
  const read = Reply.safeParse(parsed);
  if (!read.success) return { kind: 'rejected', why: 'unreadable' };
  const { text, product, reason } = read.data;
  if (product === null) return { kind: 'rejected', why: 'no_product' };
  if (!isProduct(product)) return { kind: 'rejected', why: 'not_in_catalogue' };
  if (Object.values(CURATED_ALIASES).some((alias) => alias.text === text)) return { kind: 'rejected', why: 'existing_alias' };
  if (mentions(line.text, text) === 0) return { kind: 'rejected', why: 'not_in_line' };
  return { kind: 'proposed', text, product, reason };
}

export type Asked = { readonly case: string; readonly line: Line; readonly outcome: Checked };

type Step = { readonly settings: Settings; readonly recordings: string; readonly runs: string; readonly fetch?: typeof fetch };

/**
 * One case's lines that may record a dose but match no curated name, each asked about once, masked and leak-scanned
 * like the agent's calls (ADR 0007), recorded or replayed (ADR 0008) and logged (invariant 11). Only the curated table
 * is consulted, so the step's output never depends on proposals already committed.
 */
export async function proposalsIn(caseDir: string, { settings, recordings, runs, fetch }: Step): Promise<Asked[]> {
  const identity = await readIdentity(join(caseDir, 'identity.json'));
  const { maskedLines, leaked } = await sourcesOf(caseDir, await readFile(join(caseDir, 'booklet.txt'), 'utf8'), identity);
  const unknown = maskedLines.slice(1).filter((line) => mayRecordDose(line.text) && aliasesIn(line.text, CURATED_ALIASES).length === 0);
  const log = runLog(runs, basename(caseDir), identity);
  if (leaked) {
    log({ event: 'blocked', reason: 'identity_leak' });
    return [];
  }
  if (unknown.length === 0) return [];
  const model = modelFor(settings, { recordings, identity, log, ...(fetch && { fetch }) });
  const asked: Asked[] = [];
  for (const line of unknown) {
    const { text } = await generateText({ model, system: SYSTEM, prompt: `${line.id}\t${line.text}` });
    const outcome = checkProposal(text, line);
    log({ event: 'proposal', line: line.id, outcome });
    asked.push({ case: basename(caseDir), line, outcome });
  }
  return asked;
}

type Proposal = {
  readonly text: string;
  readonly product: ProductId;
  readonly reason: string;
  readonly evidence: { readonly case: string; readonly line: Line['id']; readonly text: string }[];
};

/**
 * The proposals across cases, one per name, with every line it came from. A line naming two products would be unreadable,
 * so a name holding a shorter proposed name for the same product merges into it; a name the model gave two products,
 * or one holding a shorter name for another product, is left out for a person to read.
 */
export function gather(asked: readonly Asked[]): Proposal[] {
  const byName = new Map<string, { products: Set<ProductId>; reasons: string[]; evidence: Proposal['evidence'] }>();
  for (const { case: id, line, outcome } of asked) {
    if (outcome.kind !== 'proposed') continue;
    const name = byName.get(outcome.text) ?? { products: new Set(), reasons: [], evidence: [] };
    name.products.add(outcome.product);
    name.reasons.push(outcome.reason);
    name.evidence.push({ case: id, line: line.id, text: line.text });
    byName.set(outcome.text, name);
  }
  const accepted: Proposal[] = [];
  const shortestFirst = [...byName].sort(([a], [b]) => a.split(/\s+/).length - b.split(/\s+/).length || a.localeCompare(b));
  for (const [text, { products, reasons, evidence }] of shortestFirst) {
    if (products.size !== 1) continue;
    const [product] = [...products] as [ProductId];
    const inner = accepted.find((shorter) => mentions(text, shorter.text) > 0);
    if (inner === undefined) accepted.push({ text, product, reason: reasons[0]!, evidence: [...evidence] });
    else if (inner.product === product) inner.evidence.push(...evidence);
  }
  const order = (a: Proposal['evidence'][number], b: Proposal['evidence'][number]) => a.case.localeCompare(b.case) || a.line.localeCompare(b.line);
  return accepted.map((proposal) => ({ ...proposal, evidence: proposal.evidence.sort(order) })).sort((a, b) => a.text.localeCompare(b.text));
}
