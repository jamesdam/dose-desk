import { dateLikeMatches, mentionsMonth, writtenDates } from '../data/dates.ts';
import { POLICIES } from '../knowledge/policies.ts';
import { aliasesIn, PRODUCTS } from '../knowledge/products.ts';
import type { Entry, Escalated, Line, LineId, Pointer, VerificationReason } from '../types.ts';

/** The verified entries, with each entry's date as the booklet writes it, which a question quotes. */
export type Verified = { readonly kind: 'verified'; readonly entries: readonly Entry[]; readonly written: ReadonlyMap<LineId, string> };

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

/**
 * Code reads the product and dates from the original line; the model only said which line to read. A line needs one
 * readable date and at most one product mention; with no approved alias it is unsupported (`unknown-product`).
 */
function readEntry(line: Line): Entry | undefined {
  const aliases = aliasesIn(line.text);
  const dates = writtenDates(line.text);
  const [alias] = aliases;
  const [date] = dates;
  if (aliases.length > 1 || dateLikeMatches(line.text).length !== 1 || dates.length !== 1 || !date) return undefined;
  const [first, ...rest] = date.readings;
  if (first === undefined) return undefined;
  const readings: Entry['readings'] = [first, ...rest];
  if (alias?.status !== 'approved')
    return { line: line.id, readings, status: 'unsupported', policy: POLICIES['unknown-product'].key, ...(alias && { awaitingApproval: alias.key }) };
  const product = PRODUCTS[alias.product.id];
  return { line: line.id, product: product.key, alias: alias.key, antigens: product.antigens, readings };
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

  return {
    kind: 'verified',
    entries: read.map(({ entry }) => entry).filter((entry) => entry !== undefined),
    // A read entry has exactly one written date.
    written: new Map(read.map(({ line }) => [line.id, writtenDates(line.text)[0]!.written])),
  };
}
