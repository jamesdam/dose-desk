import { POLICIES } from '../knowledge/policies.ts';
import type { Rules } from '../knowledge/rules.ts';
import type { DimensionId, Entry, KnowledgeRef, LineId, Question, Verdict } from '../types.ts';

const lineNumber = (line: LineId) => Number(line.slice('S1-L'.length));
const isDate = (id: DimensionId): id is `date:${LineId}` => id.startsWith('date:');
const lineOf = (id: `date:${LineId}`): LineId => id.slice('date:'.length) as LineId;

/**
 * conflicting-date v1 asks about the date dimension in the most splitBy lists, ties to the earlier line (SPEC.md
 * invariant 3). With no date split there is no question: only an approval can settle a split by proposed items.
 */
export function questionFor(verdicts: readonly Verdict[], entries: readonly Entry[], written: ReadonlyMap<LineId, string>): Question | undefined {
  const splits = verdicts.flatMap((verdict) => ('splitBy' in verdict ? verdict.splitBy.filter(isDate) : []));
  const count = (id: `date:${LineId}`) => splits.filter((split) => split === id).length;
  const [dimension] = [...new Set(splits)].sort((a, b) => count(b) - count(a) || lineNumber(lineOf(a)) - lineNumber(lineOf(b)));
  if (dimension === undefined) return undefined;
  const line = lineOf(dimension);
  const [first, second, ...rest] = entries.find((entry) => entry.line === line)!.readings;
  const writtenDate = written.get(line);
  if (writtenDate === undefined) throw new Error(`${line} has no written date for the question to quote`);
  const split = { line, written: writtenDate, readings: [first, second!, ...rest] as const };
  const policy = POLICIES['conflicting-date'];
  return {
    policy: policy.key,
    dimension,
    text: policy.question(split),
    answers: policy.answers(split).map((answer) => (answer.answer === 'reading' ? answer.date : answer.answer)),
  };
}

/** The proposed items some verdict's split turns on: the rules, and the aliases its unsupported entries await. */
export function awaitingApprovalIn(verdicts: readonly Verdict[], entries: readonly Entry[], rules: Rules): KnowledgeRef[] {
  const splits = new Set(verdicts.flatMap((verdict) => ('splitBy' in verdict ? verdict.splitBy : [])));
  const items = [
    ...Object.values(rules).flatMap(({ key }) => (splits.has(`rule:${key.id}` as DimensionId) ? [key] : [])),
    ...entries.flatMap((entry) =>
      'awaitingApproval' in entry && entry.awaitingApproval && splits.has(`product:${entry.line}`) ? [entry.awaitingApproval] : [],
    ),
  ];
  return [...new Map(items.map((item) => [`${item.id} v${item.version}`, item])).values()].sort((a, b) => a.id.localeCompare(b.id));
}
