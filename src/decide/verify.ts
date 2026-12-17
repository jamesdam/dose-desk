import { dateLikeMatches, mentionsMonth, writtenDates } from '../data/dates.ts';
import { aliasesIn, PRODUCTS } from '../knowledge/products.ts';
import { R2 } from '../knowledge/rules.ts';
import type { Antigen, Entry, Escalated, Line, LineId, Pointer, VerificationReason } from '../types.ts';

export type Verified = { readonly kind: 'verified'; readonly entries: readonly Entry[] };

function isPointer(value: unknown): value is Pointer {
  if (typeof value !== 'object' || value === null) return false;
  const { source, line, text } = value as Record<string, unknown>;
  return source === 'S1' && Number.isInteger(line) && typeof text === 'string';
}

/** Boundary check on the model's output. Fields other than the pointers (claimed dates, verdicts, narrative) are never read. */
function pointersIn(response: unknown): Pointer[] {
  const entries = typeof response === 'object' && response !== null ? (response as Record<string, unknown>).entries : undefined;
  if (!Array.isArray(entries) || !entries.every(isPointer)) throw new Error('Model response is not a list of pointers: {"entries": [{ source, line, text }]}');
  return entries;
}

/** Only R2 is wired so far (MMR), so a product with any other antigen would drop out of the assessment silently. */
const evaluated = (antigens: readonly Antigen[]) => antigens.every((antigen) => R2.antigens.some((judged) => judged === antigen));

/**
 * Code reads the product and dates from the original line; the model only said which line to read.
 * A proposed alias or a product the engine can't evaluate leaves the entry unreadable until S2b gives it worlds and rules.
 */
function readEntry(line: Line): Entry | undefined {
  const aliases = aliasesIn(line.text);
  const dates = writtenDates(line.text);
  const [alias] = aliases;
  const [date] = dates;
  if (aliases.length !== 1 || !alias || alias.status !== 'approved' || dateLikeMatches(line.text).length !== 1 || dates.length !== 1 || !date) return undefined;
  const product = PRODUCTS[alias.product.id];
  if (!evaluated(product.antigens)) return undefined;
  const [first, ...rest] = date.readings;
  if (first === undefined) return undefined;
  return { line: line.id, product: product.key, alias: alias.key, antigens: product.antigens, readings: [first, ...rest] };
}

const escalate = (reason: VerificationReason, lines: readonly LineId[]): Escalated => ({ kind: 'escalated', reason, lines });

export function verify(response: unknown, lines: readonly Line[], maskedLines: readonly Line[]): Verified | Escalated {
  // Every pointer is checked before de-duplication; line numbers are then de-duplicated and sorted by code,
  // so pointer order and repetition can't change the assessment.
  const pointers = pointersIn(response);
  const rejected = new Set(pointers.filter((pointer) => maskedLines[pointer.line - 1]?.text !== pointer.text).map((pointer) => pointer.line));
  if (rejected.size > 0)
    return escalate(
      'pointer_rejected',
      [...rejected].sort((a, b) => a - b).map((line): LineId => `S1-L${line}`),
    );
  const pointed = [...new Set(pointers.map((pointer) => pointer.line))].sort((a, b) => a - b);

  const accepted = pointed.map((line) => lines[line - 1]).filter((line) => line !== undefined);
  const read = accepted.map((line) => ({ line, entry: readEntry(line) }));
  const unreadable = read.filter(({ entry }) => entry === undefined);
  if (unreadable.length > 0)
    return escalate(
      'entry_unreadable',
      unreadable.map(({ line }) => line.id),
    );

  // Any sign of a dose counts as uncovered, so a dose the model skipped can't vanish because its date is in an unparsed format.
  const mayRecordDose = (text: string) => dateLikeMatches(text).length > 0 || aliasesIn(text).length > 0 || mentionsMonth(text);
  const uncovered = lines.filter((line) => !accepted.includes(line) && mayRecordDose(line.text));
  if (uncovered.length > 0)
    return escalate(
      'coverage_gap',
      uncovered.map((line) => line.id),
    );

  return { kind: 'verified', entries: read.map(({ entry }) => entry).filter((entry) => entry !== undefined) };
}
