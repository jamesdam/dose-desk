import { isCalendarDate } from '../data/child.ts';
import { RULES } from '../knowledge/rules.ts';
import type { ApprovalRecord, Assessment, Child, Entry, IsoDate, LineId } from '../types.ts';
import { assess } from './assess.ts';
import { awaitingApprovalIn, questionFor } from './question.ts';
import type { Verified } from './verify.ts';

/** The nurse's answer to a date question: one of the entry's readings, or "I don't know", which pins nothing (ADR 0002). */
export type Answer = { readonly line: LineId; readonly reading: IsoDate | "I don't know" };

/** What the nurse and the medical lead add after the model step (SPEC.md invariant 12). */
export type Inputs = { readonly answers: readonly Answer[]; readonly travel: readonly LineId[]; readonly approvals: readonly ApprovalRecord[] };

const isLine = (text: string): text is LineId => /^S1-L[1-9]\d*$/.test(text);

/** Boundary check on `--answer S1-L<n>=YYYY-MM-DD` or `--answer "S1-L<n>=I don't know"`. */
export function answerFrom(text: string): Answer {
  const at = text.indexOf('=');
  const [line, reading] = [text.slice(0, at), text.slice(at + 1)];
  if (at < 0 || !isLine(line) || (reading !== "I don't know" && !isCalendarDate(reading)))
    throw new Error(`--answer ${text}: expected S1-L<n>=YYYY-MM-DD or "S1-L<n>=I don't know"`);
  return { line, reading };
}

/** Boundary check on `--travel S1-L<n>`: the nurse confirms that dose was given for travel. */
export function travelFrom(text: string): LineId {
  if (!isLine(text)) throw new Error(`--travel ${text}: expected S1-L<n>`);
  return text;
}

/**
 * Reruns code only, with no model step (ADR 0002, SPEC.md invariant 12): each answer narrows its entry to the reading
 * given, then the engine assesses under the travel inputs and approvals, and the assessment gains its question. An input naming no entry, or an answer naming
 * no reading of it, is an error.
 */
export function decide({ entries, written }: Verified, child: Child, { answers, travel, approvals }: Inputs): Assessment {
  const entryOf = (line: LineId) => {
    const entry = entries.find((candidate) => candidate.line === line);
    if (entry === undefined) throw new Error(`${line} names no entry`);
    return entry;
  };
  travel.forEach(entryOf);
  const answered = new Map<LineId, Answer['reading']>();
  for (const { line, reading } of answers) {
    const entry = entryOf(line);
    if (answered.has(line)) throw new Error(`${line} is answered twice`);
    if (reading !== "I don't know" && !entry.readings.includes(reading))
      throw new Error(`${reading} is not a reading of ${line} (${entry.readings.join(', ')})`);
    answered.set(line, reading);
  }
  const pinned = entries.map((entry): Entry => {
    const reading = answered.get(entry.line);
    return reading === undefined || reading === "I don't know" ? entry : { ...entry, readings: [reading] };
  });
  const assessment = assess(pinned, child, travel, { rules: RULES, approvals });
  if (assessment.kind !== 'assessed') return assessment;
  const question = questionFor(assessment.verdicts, pinned, written);
  const awaiting = awaitingApprovalIn(assessment.verdicts, pinned, RULES);
  return { ...assessment, ...(question && { question }), ...(awaiting.length > 0 && { awaitingApproval: awaiting }) };
}
