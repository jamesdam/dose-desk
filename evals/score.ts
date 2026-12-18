import type { Antigen, Assessment, IsoDate, KnowledgeRef, LineId } from '../src/types.ts';
import type { Injection, Plan as PlanLabel, Verdict as VerdictLabel } from './inject.ts';

/** An S5a expected file, as `evals/generate.ts` writes it: the fields the scorer reads (spec 007). */
export type Expected = {
  readonly history: readonly { readonly product: KnowledgeRef; readonly date: IsoDate }[];
  readonly injections: readonly Injection[];
  readonly verdicts: readonly ({ readonly line: LineId; readonly antigen: Antigen } & VerdictLabel)[];
  readonly plans: readonly ({ readonly antigen: Antigen } & PlanLabel)[];
  readonly question: LineId | null;
  readonly pairs: readonly (readonly [LineId, LineId])[];
};

/** Expected items scored: correct, and not returned, which an escalated case's items all are (spec 010 check 1). */
export type Tally = { readonly total: number; readonly correct: number; readonly notReturned: number };

/** A difference from the expected file, by line (or pair, or `plan`) and antigen. */
export type Failure = {
  readonly kind: 'wrong' | 'missing' | 'repeated' | 'unexpected' | 'missing pair' | 'extra pair';
  readonly where: string;
  readonly antigen?: Antigen;
  readonly expected: string;
  readonly got: string;
};

export type CaseScore = { readonly verdicts: Tally; readonly plans: Tally; readonly failures: readonly Failure[] };

/** One expected item: what was returned for it, and whether that matches. */
type Item = {
  readonly where: string;
  readonly antigen: Antigen;
  readonly expected: string;
  readonly got: readonly string[];
  readonly ok: (got: string) => boolean;
};

const pairName = ([first, second]: readonly [LineId, LineId]) => `${first} + ${second}`;

/** Scores one case's assessment against its expected file (spec 010 check 1). */
export function score(expected: Expected, assessment: Assessment): CaseScore {
  const assessedCase = assessment.kind === 'assessed' ? assessment : undefined;
  const verdicts = assessedCase?.verdicts ?? [];
  const plans = assessedCase?.plan ?? [];
  const statusesAt = (line: LineId, antigen: Antigen) =>
    verdicts.filter((verdict) => verdict.line === line && verdict.antigen === antigen).map(({ status }) => status);

  // A duplicate pair is one item per antigen, at its first line, scored only by its joint statuses (spec 007, decision 4).
  const duplicates = expected.injections.flatMap((injection) => (injection.kind === 'duplicate' ? [injection] : []));
  const pairItem = ({ lines, jointly }: (typeof duplicates)[number], antigen: Antigen): Item => {
    const [first, second] = [statusesAt(lines[0], antigen), statusesAt(lines[1], antigen)];
    const got =
      first.length === 0 || second.length === 0 ? [] : first.length === 1 && second.length === 1 ? [`${first[0]} + ${second[0]}`] : [...first, ...second];
    return { where: pairName(lines), antigen, expected: 'jointly', got, ok: (joint) => jointly.some(([a, b]) => joint === `${a} + ${b}`) };
  };

  const verdictItems = expected.verdicts.flatMap((label): Item[] => {
    const { line, antigen } = label;
    const duplicate = duplicates.find(({ lines }) => lines.includes(line));
    if (duplicate !== undefined) return duplicate.lines[0] === line ? [pairItem(duplicate, antigen)] : [];
    if ('accepted' in label)
      return [
        {
          where: line,
          antigen,
          expected: label.accepted.join(' or '),
          got: statusesAt(line, antigen),
          ok: (got) => label.accepted.some((status) => status === got),
        },
      ];
    // An unknown product is an entry with no verdicts: it is right only as an unsupported entry crediting nothing.
    const entry = assessedCase?.entries.find((candidate) => candidate.line === line);
    const got = [...(entry !== undefined && 'status' in entry ? [entry.status] : []), ...statusesAt(line, antigen)];
    return [{ where: line, antigen, expected: label.status, got, ok: (status) => status === label.status }];
  });

  const planItems = expected.plans.map((label): Item => ({
    where: 'plan',
    antigen: label.antigen,
    expected: label.status,
    got: plans.filter(({ antigen }) => antigen === label.antigen).map(({ status }) => status),
    ok: (got) => got === label.status,
  }));

  const failures: Failure[] = [];
  const tally = (items: readonly Item[]): Tally => {
    let correct = 0;
    let notReturned = 0;
    for (const { where, antigen, expected: wanted, got, ok } of items) {
      const failure = { where, antigen, expected: wanted, got: got.join(' + ') || 'none' };
      if (got.length === 0) {
        notReturned += 1;
        failures.push({ kind: 'missing', ...failure });
      } else if (got.length > 1) failures.push({ kind: 'repeated', ...failure });
      else if (ok(got[0]!)) correct += 1;
      else failures.push({ kind: 'wrong', ...failure });
    }
    return { total: items.length, correct, notReturned };
  };
  const verdictTally = tally(verdictItems);
  const planTally = tally(planItems);

  const expectedVerdicts = new Set(expected.verdicts.map(({ line, antigen }) => `${line} ${antigen}`));
  for (const { line, antigen, status } of verdicts)
    if (!expectedVerdicts.has(`${line} ${antigen}`)) failures.push({ kind: 'unexpected', where: line, antigen, expected: 'none', got: status });
  const expectedPlans = new Set(expected.plans.map(({ antigen }) => antigen));
  for (const { antigen, status } of plans)
    if (!expectedPlans.has(antigen)) failures.push({ kind: 'unexpected', where: 'plan', antigen, expected: 'none', got: status });

  // Pairs are compared directly: dropping a conflict's link can leave the case's queue status unchanged.
  const proposed = (assessedCase?.proposedLinks ?? []).map(pairName);
  const wanted = expected.pairs.map(pairName);
  for (const pair of wanted) if (!proposed.includes(pair)) failures.push({ kind: 'missing pair', where: pair, expected: 'proposed', got: 'none' });
  for (const pair of proposed) if (!wanted.includes(pair)) failures.push({ kind: 'extra pair', where: pair, expected: 'none', got: 'proposed' });

  // An escalated case returns nothing, so its items count as not returned; the case itself is listed once (check 3).
  return { verdicts: verdictTally, plans: planTally, failures: assessedCase === undefined ? [] : failures };
}
