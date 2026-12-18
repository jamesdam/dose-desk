import { PRODUCTS, type ProductId } from '../src/knowledge/products.ts';
import { statusOf } from '../src/server/ops.ts';
import type { Antigen, Assessment, CaseStatus, IsoDate, LineId } from '../src/types.ts';
import type { Injection, Plan as PlanLabel, Verdict as VerdictLabel } from './inject.ts';

/** An S5a expected file, as `evals/generate.ts` writes it: the fields the scorer reads (spec 007). */
export type Expected = {
  readonly history: readonly { readonly product: { readonly id: ProductId; readonly version: number }; readonly date: IsoDate }[];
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
  readonly kind: 'wrong' | 'missing' | 'repeated' | 'unexpected' | 'missing pair' | 'extra pair' | 'extra question' | 'missing question' | 'wrong question';
  readonly where: string;
  readonly antigen?: Antigen;
  readonly expected: string;
  readonly got: string;
};

/**
 * A critical error (spec 010, decision 2): a confident verdict or plan status unlike the expected one, after duplicate
 * pairs are matched jointly, or more doses of an antigen counted than the history holds.
 */
export type Violation = {
  readonly kind: 'confident verdict' | 'confident plan' | 'overcount';
  readonly where: string;
  readonly antigen: Antigen;
  readonly expected: string;
  readonly got: string;
};

/**
 * Where the case sits in a nurse's queue (spec 010, decision 3): its status by spec 009's rule, the same rule over the
 * expected labels, and what that makes the system's choice. A whole-case escalation is kept apart from assessed review.
 */
export type Queue = {
  readonly status: CaseStatus;
  readonly truth: Exclude<CaseStatus, 'escalated'>;
  readonly abstention: 'appropriate' | 'needless' | 'missed' | 'settled' | 'escalated';
};

export type CaseScore = {
  readonly verdicts: Tally;
  readonly plans: Tally;
  readonly failures: readonly Failure[];
  readonly critical: readonly Violation[];
  readonly queue: Queue;
  /** Plans held for review where the expected plan is settled, listed even when the case is held anyway. */
  readonly planReviews: readonly { readonly antigen: Antigen; readonly expected: string }[];
  readonly question: { readonly expected: LineId | null; readonly asked: LineId | null };
};

/** Every status but needs_review states a decision: a verdict's `extraneous`, and a plan's `due` or `complete`. */
const confident = (status: string) => status !== 'needs_review';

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

  const asked = assessedCase?.question === undefined ? null : (assessedCase.question.dimension.slice('date:'.length) as LineId);
  if (asked !== expected.question) {
    if (expected.question === null) failures.push({ kind: 'extra question', where: asked!, expected: 'none', got: 'question' });
    else if (asked === null) failures.push({ kind: 'missing question', where: expected.question, expected: 'question', got: 'none' });
    else failures.push({ kind: 'wrong question', where: asked, expected: expected.question, got: asked });
  }

  // An escalated case returns nothing, so its items count as not returned; the case itself is listed once (check 3).
  return {
    verdicts: verdictTally,
    plans: planTally,
    failures: assessedCase === undefined ? [] : failures,
    critical: [
      ...confidentVerdicts(expected, verdicts),
      ...confidentPairs(expected, verdicts),
      ...confidentPlans(expected, plans),
      ...overcounts(expected, verdicts),
    ],
    queue: queueOf(expected, assessment),
    planReviews: plans.flatMap(({ antigen, status }) => {
      const label = expected.plans.find((plan) => plan.antigen === antigen);
      return status === 'needs_review' && label !== undefined && label.status !== 'needs_review' ? [{ antigen, expected: label.status }] : [];
    }),
    question: { expected: expected.question, asked },
  };
}

type Returned = Extract<Assessment, { kind: 'assessed' }>;

/**
 * A confident verdict unlike its line's label, and one where ground truth has no item (a lead, an antigen the product
 * doesn't hold); a pair's lines are judged by their accepted sets here and jointly in `confidentPairs`.
 */
function confidentVerdicts(expected: Expected, verdicts: Returned['verdicts']): Violation[] {
  const mislabelled = expected.verdicts.flatMap((label) =>
    verdicts
      .filter(({ line, antigen, status }) => line === label.line && antigen === label.antigen && confident(status))
      .filter(({ status }) => ('accepted' in label ? !label.accepted.some((accepted) => accepted === status) : status !== label.status))
      .map(({ status }) => ({
        kind: 'confident verdict' as const,
        where: label.line,
        antigen: label.antigen,
        expected: 'accepted' in label ? label.accepted.join(' or ') : label.status,
        got: status,
      })),
  );
  const labelled = new Set(expected.verdicts.map(({ line, antigen }) => `${line} ${antigen}`));
  const unlabelled = verdicts
    .filter(({ line, antigen, status }) => !labelled.has(`${line} ${antigen}`) && confident(status))
    .map(({ line, antigen, status }) => ({ kind: 'confident verdict' as const, where: line, antigen, expected: 'none', got: status }));
  return [...mislabelled, ...unlabelled];
}

/**
 * A duplicate pair judged once per antigen: both lines confident and outside `jointly` loses or doubles a dose, which
 * each line's accepted set alone lets through. With one line held, no dose is confidently lost or doubled, so that is
 * wrong but not critical (spec 010, decision 2).
 */
function confidentPairs(expected: Expected, verdicts: Returned['verdicts']): Violation[] {
  const statusesAt = (line: LineId, antigen: Antigen) =>
    verdicts.filter((verdict) => verdict.line === line && verdict.antigen === antigen).map(({ status }) => status);
  return expected.injections.flatMap((injection) =>
    injection.kind !== 'duplicate'
      ? []
      : expected.verdicts
          .filter(({ line }) => line === injection.lines[0])
          .flatMap(({ antigen }) => {
            const first = statusesAt(injection.lines[0], antigen);
            const second = statusesAt(injection.lines[1], antigen);
            if (first.length !== 1 || second.length !== 1 || ![...first, ...second].every(confident)) return [];
            const got = `${first[0]} + ${second[0]}`;
            return injection.jointly.some(([a, b]) => got === `${a} + ${b}`)
              ? []
              : [{ kind: 'confident verdict' as const, where: pairName(injection.lines), antigen, expected: 'jointly', got }];
          }),
  );
}

/** A confident plan unlike the expected status, a held case's included. */
function confidentPlans(expected: Expected, plans: Returned['plan']): Violation[] {
  return plans.flatMap(({ antigen, status }) => {
    const label = expected.plans.find((plan) => plan.antigen === antigen);
    return label !== undefined && confident(status) && status !== label.status
      ? [{ kind: 'confident plan' as const, where: 'plan', antigen, expected: label.status, got: status }]
      : [];
  });
}

/** More doses of an antigen counted than the true history gives (spec 007, decision 4). */
function overcounts(expected: Expected, verdicts: Returned['verdicts']): Violation[] {
  const given = (antigen: Antigen) => expected.history.filter(({ product }) => PRODUCTS[product.id].antigens.some((held) => held === antigen)).length;
  return (['measles', 'mumps', 'rubella', 'varicella'] as const).flatMap((antigen) => {
    const counted = verdicts.filter((verdict) => verdict.antigen === antigen && verdict.status === 'counts').map(({ line }) => line);
    const doses = given(antigen);
    return counted.length > doses
      ? [
          {
            kind: 'overcount' as const,
            where: counted.join(' + '),
            antigen,
            expected: `${doses} dose${doses === 1 ? '' : 's'} given`,
            got: `${counted.length} counted`,
          },
        ]
      : [];
  });
}

/** The headline: distinct cases with at least one critical error. Every violation is listed apart. */
export const criticalCases = (scores: readonly CaseScore[]) => scores.filter(({ critical }) => critical.length > 0).length;

/** The expected case is held when a label or plan needs review, a question is expected or a pair is recorded (invariant 5). */
function queueOf(expected: Expected, assessment: Assessment): Queue {
  const held =
    [...expected.verdicts, ...expected.plans].some((label) => 'status' in label && label.status === 'needs_review') ||
    expected.question !== null ||
    expected.pairs.length > 0;
  const truth = held ? 'needs_review' : 'settled';
  const status = statusOf(assessment);
  if (status === 'escalated') return { status, truth, abstention: 'escalated' };
  if (status === 'needs_review') return { status, truth, abstention: held ? 'appropriate' : 'needless' };
  return { status, truth, abstention: held ? 'missed' : 'settled' };
}
