import { isCalendarDate } from '../data/child.ts';
import { RULES } from '../knowledge/rules.ts';
import type { Answer, ApprovalRecord, Assessment, Child, LineId } from '../types.ts';
import { assess } from './assess.ts';
import { possibleSameDose } from './links.ts';
import { awaitingApprovalIn, questionFor } from './question.ts';
import type { Verified } from './verify.ts';

/** What the nurse and the medical lead add after the model step (SPEC.md invariant 12). */
export type Inputs = { readonly answers: readonly Answer[]; readonly travel: readonly LineId[]; readonly approvals: readonly ApprovalRecord[] };

/** An answer or travel input the case can't take: the nurse's input is wrong, not the engine. */
export class InputError extends Error {}

const isLine = (text: string): text is LineId => /^S1-L[1-9]\d*$/.test(text);

/** Boundary check on `--answer S1-L<n>=YYYY-MM-DD` or `--answer "S1-L<n>=I don't know"`. */
export function answerFrom(text: string): Answer {
  const at = text.indexOf('=');
  const [line, reading] = [text.slice(0, at), text.slice(at + 1)];
  if (at < 0 || !isLine(line) || (reading !== "I don't know" && !isCalendarDate(reading))) {
    // A date in the right shape that the calendar lacks gets its own message, so 2025-02-31 isn't mistaken for a format slip.
    if (isLine(line) && /^\d{4}-\d{2}-\d{2}$/.test(reading)) throw new InputError(`--answer ${text}: ${reading} is not a real date`);
    throw new InputError(`--answer ${text}: expected S1-L<n>=YYYY-MM-DD or "S1-L<n>=I don't know"`);
  }
  return { line, reading };
}

/** Boundary check on `--travel S1-L<n>`: the nurse confirms that dose was given for travel. */
export function travelFrom(text: string): LineId {
  if (!isLine(text)) throw new InputError(`--travel ${text}: expected S1-L<n>`);
  return text;
}

/**
 * Reruns code only, with no model step (ADR 0002, SPEC.md invariant 12): each answer pins its entry's date dimension to
 * the reading given, the engine assesses under the answers, travel inputs and approvals, and the assessment gains its
 * question. An input naming no entry, travel on a dose with no measles antigen, or an answer naming no reading of its
 * entry, is an error.
 */
export function decide({ entries, written, leads, links }: Verified, child: Child, { answers, travel, approvals }: Inputs): Assessment {
  const entryOf = (line: LineId) => {
    const entry = entries.find((candidate) => candidate.line === line);
    if (entry === undefined) throw new InputError(`${line} names no entry`);
    return entry;
  };
  // R7 judges only measles-containing doses, so travel on any other read dose would be ignored; an unsupported entry's
  // content is open, so it may be one.
  for (const line of travel) {
    const entry = entryOf(line);
    if ('antigens' in entry && !entry.antigens.some((antigen) => RULES.R7.antigens.some((covered) => covered === antigen)))
      throw new InputError(`--travel ${line}: R7 covers measles-containing doses only, and ${line} is ${entry.product.id}`);
  }
  const answered = new Set<LineId>();
  for (const { line, reading } of answers) {
    const entry = entryOf(line);
    if (answered.has(line)) throw new InputError(`${line} is answered twice`);
    if (reading !== "I don't know" && !entry.readings.includes(reading))
      throw new InputError(`${reading} is not a reading of ${line} (${entry.readings.join(', ')})`);
    answered.add(line);
  }
  const assessment = assess(entries, child, travel, answers, { rules: RULES, approvals });
  if (assessment.kind !== 'assessed') return assessment;
  const question = questionFor(assessment.verdicts, entries, written);
  const awaiting = awaitingApprovalIn(assessment.verdicts, entries, RULES);
  // Spec 008 decision 3: the engine's detector proposes pairs too, over entries after approvals and answers; the
  // model's verified pairs join them, once each, in entry order. Nothing is merged (invariant 5).
  const pinned = assessment.entries.map((entry) => {
    const answer = answers.find((given) => given.line === entry.line && given.reading !== "I don't know");
    return answer === undefined ? entry : { ...entry, readings: [answer.reading] as const };
  });
  const { duplicates, conflicts } = possibleSameDose(pinned);
  const order = (line: LineId) => entries.findIndex((entry) => entry.line === line);
  const proposed = [...new Map([...links, ...duplicates, ...conflicts].map((pair) => [pair.join(' '), pair])).values()].sort(
    ([a, b], [c, d]) => order(a) - order(c) || order(b) - order(d),
  );
  return {
    ...assessment,
    ...(question && { question }),
    ...(awaiting.length > 0 && { awaitingApproval: awaiting }),
    ...(leads.length > 0 && { leads }),
    ...(proposed.length > 0 && { proposedLinks: proposed }),
  };
}
