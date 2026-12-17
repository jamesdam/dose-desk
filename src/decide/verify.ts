import { dateLikeMatches, mentionsMonth, writtenDates } from '../data/dates.ts';
import { POLICIES } from '../knowledge/policies.ts';
import { aliasesIn, PRODUCTS } from '../knowledge/products.ts';
import type { Entry, Escalated, Line, LineId, Pointer, ProposedLink, RecollectionLine, RecollectionLineId, VerificationReason } from '../types.ts';

/** The verified entries, with each entry's date as the booklet writes it, which a question quotes, and the leads. */
export type Verified = {
  readonly kind: 'verified';
  readonly entries: readonly Entry[];
  readonly written: ReadonlyMap<LineId, string>;
  readonly leads: readonly RecollectionLineId[];
  readonly links: readonly ProposedLink[];
};

/** S2, the parent's recollection, as read and as the model saw it; empty when the case has no `parent.txt`. */
export type Recollection = { readonly lines: readonly RecollectionLine[]; readonly masked: readonly RecollectionLine[] };

function isPointer(value: unknown): value is Pointer {
  if (typeof value !== 'object' || value === null) return false;
  const { source, line, text } = value as Record<string, unknown>;
  return (source === 'S1' || source === 'S2') && Number.isInteger(line) && typeof text === 'string';
}

/** Boundary check on the model's output. Fields other than the pointers (claimed dates, verdicts, narrative) are never read. */
function pointersIn(response: unknown): { entries: Pointer[]; leads: Pointer[] } {
  const { entries, leads = [] } = typeof response === 'object' && response !== null ? (response as Record<string, unknown>) : {};
  if (!Array.isArray(entries) || !entries.every(isPointer) || !Array.isArray(leads) || !leads.every(isPointer))
    throw new Error('Model response is not a list of pointers: {"entries": [{ source, line, text }], "leads"?: [...]}');
  return { entries, leads };
}

/** Boundary check on the model's possible duplicates: pairs of line ids, verified against the entries by the caller. */
function pairsIn(response: unknown): (readonly [unknown, unknown])[] {
  const { possibleDuplicates = [] } = response as Record<string, unknown>;
  const isPair = (pair: unknown): pair is [unknown, unknown] => Array.isArray(pair) && pair.length === 2;
  if (!Array.isArray(possibleDuplicates) || !possibleDuplicates.every(isPair))
    throw new Error('Model response has possibleDuplicates that are not pairs of line ids: [["S1-L<n>", "S1-L<n>"]]');
  return possibleDuplicates;
}

/** A named pair is proposed only as two different entries, each pair and the list in line order, so order and repetition can't change a byte. */
function proposedLinks(response: unknown, entries: readonly LineId[]): ProposedLink[] {
  const order = (id: LineId) => entries.indexOf(id);
  const isEntry = (id: unknown): id is LineId => entries.includes(id as LineId);
  const pairs = pairsIn(response)
    .filter((pair): pair is [LineId, LineId] => isEntry(pair[0]) && isEntry(pair[1]) && pair[0] !== pair[1])
    .map(([first, second]): ProposedLink => (order(first) < order(second) ? [first, second] : [second, first]));
  const unique = new Map(pairs.map((pair) => [pair.join(' '), pair]));
  return [...unique.values()].sort(([a, b], [c, d]) => order(a) - order(c) || order(b) - order(d));
}

// Any sign of a dose counts, so a dose the model skipped can't vanish because its date is in an unparsed format.
export const mayRecordDose = (text: string) => dateLikeMatches(text).length > 0 || aliasesIn(text).length > 0 || mentionsMonth(text);

/** The booklet lines code points at with no model: every line after the first (the identity line) that may record a dose. */
export const dosePointers = (lines: readonly Line[]) => lines.flatMap((line, index) => (index > 0 && mayRecordDose(line.text) ? [{ id: line.id, index }] : []));

/** A clinic stamp: text in parentheses at the end of a line. */
const STAMP = /\(([^()]+)\)\s*$/;

/**
 * Code reads the product and dates from the original line; the model only said which line to read. A line needs one
 * readable date and at most one product mention; with no approved alias it is unsupported (`unknown-product`).
 */
export function readEntry(line: Line): Entry | undefined {
  const aliases = aliasesIn(line.text);
  const dates = writtenDates(line.text);
  const [alias] = aliases;
  const [date] = dates;
  if (aliases.length > 1 || dateLikeMatches(line.text).length !== 1 || dates.length !== 1 || !date) return undefined;
  const [first, ...rest] = date.readings;
  if (first === undefined) return undefined;
  const readings: Entry['readings'] = [first, ...rest];
  // Padding is not a different recorder, and an empty stamp is none. An unsupported entry keeps its stamp too, so an
  // approval that reads its product can still find a second recorder (code review of spec 008 PR A, finding 4).
  const recorder = STAMP.exec(line.text)?.[1]!.trim();
  const stamped = recorder ? { recorder } : {};
  if (alias?.status !== 'approved')
    return {
      line: line.id,
      readings,
      status: 'unsupported',
      policy: POLICIES['unknown-product'].key,
      ...(alias && { awaitingApproval: alias.key }),
      ...stamped,
    };
  const product = PRODUCTS[alias.product.id];
  return { line: line.id, product: product.key, alias: alias.key, antigens: product.antigens, readings, ...stamped };
}

const escalate = (reason: VerificationReason, lines: readonly LineId[]): Escalated => ({ kind: 'escalated', reason, lines });

export function verify(response: unknown, lines: readonly Line[], maskedLines: readonly Line[], recollection: Recollection): Verified | Escalated {
  // The source's kind alone decides (decision 3): an S1 pointer in `entries` is an entry candidate, one in `leads`
  // covers nothing but still needs an entry, and a verified S2 pointer in either array is a lead.
  const { entries: given, leads: pointedLeads } = pointersIn(response);
  const pointers = given.filter((pointer) => pointer.source === 'S1');
  const bookletLeads = pointedLeads.filter((pointer) => pointer.source === 'S1');
  const ledTo = new Set(
    [...given, ...pointedLeads]
      .filter((pointer) => pointer.source === 'S2' && recollection.masked[pointer.line - 1]?.text === pointer.text)
      .map((pointer) => pointer.line),
  );
  // Every booklet pointer, in either array, is checked as a whole line before de-duplication; line numbers are then
  // de-duplicated and sorted by code, so pointer order and repetition can't change the assessment.
  const rejected = new Set(
    [...pointers, ...bookletLeads].filter((pointer) => maskedLines[pointer.line - 1]?.text !== pointer.text).map((pointer) => pointer.line),
  );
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

  // A booklet line the model filed as a lead is a dose it saw: only a verified entry covers it, whatever its text.
  const filedAsLead = new Set(bookletLeads.map((pointer) => pointer.line));
  const uncovered = lines.filter((line, index) => !accepted.includes(line) && (filedAsLead.has(index + 1) || mayRecordDose(line.text)));
  if (uncovered.length > 0)
    return escalate(
      'coverage_gap',
      uncovered.map((line) => line.id),
    );

  const entries = read.map(({ entry }) => entry).filter((entry) => entry !== undefined);
  return {
    kind: 'verified',
    entries,
    // A read entry has exactly one written date.
    written: new Map(read.map(({ line }) => [line.id, writtenDates(line.text)[0]!.written])),
    // A recollection line with a sign of a dose is a lead even when the model didn't point at it.
    leads: recollection.lines.filter((line, index) => ledTo.has(index + 1) || mayRecordDose(line.text)).map((line) => line.id),
    links: proposedLinks(
      response,
      entries.map((entry) => entry.line),
    ),
  };
}
