import { POLICIES } from '../knowledge/policies.ts';
import { ALIASES, PRODUCTS } from '../knowledge/products.ts';
import type { Rules } from '../knowledge/rules.ts';
import type {
  Alternative,
  Answer,
  Antigen,
  ApprovalRecord,
  Assessment,
  Because,
  Child,
  DimensionId,
  EngineReason,
  Entry,
  Escalated,
  Interval,
  IsoDate,
  LineId,
  Outcome,
  ProposedLink,
  ReadEntry,
  UnsupportedEntry,
  RuleRef,
  Verdict,
} from '../types.ts';
import { addPeriod } from './calendar.ts';
import { conflictOn, possibleSameDose } from './links.ts';
import { offer, planFor, type Draft, type DueDraft } from './plan.ts';
import { splitBy, worldsOf, type Dimension, type World } from './worlds.ts';

const DAY_MS = 86_400_000;
const IN_FORCE = 'in force';
const SEPARATE = 'separate';
const ONE_DOSE = 'one dose';
const linkOf = ([a, b]: ProposedLink): DimensionId => `link:${a}~${b}`;

/** What the engine judges by (ADR 0011): the rules table, and the approvals that pin proposed items in force. */
export type Knowledge = { readonly rules: Rules; readonly approvals: readonly ApprovalRecord[] };

/** The proposed rules; each that can touch the case is evaluated in force and out of force (ADR 0006). */
type Proposed = Rules['P1' | 'P2' | 'P3' | 'P4' | 'P5'];
const proposedOf = ({ P1, P2, P3, P4, P5 }: Rules): readonly Proposed[] => [P1, P2, P3, P4, P5];

/** An unsupported entry's possible contents: each antigen set in the product table, or no dose at all (QUESTIONS.md). */
const CONTENTS = new Map<string, readonly Antigen[]>([
  ...Object.values(PRODUCTS).map((product) => [product.antigens.join('+'), product.antigens] as const),
  ['none', []],
]);

/** What the walk judges: a verified entry, or the dose a plan proposes on its day, which has no product yet. */
type Dose = Entry | { readonly line: LineId; readonly readings: readonly [IsoDate]; readonly antigens: readonly Antigen[]; readonly planned: true };

/** An entry's antigens in a world: its product's, or for an unsupported entry the content pinned there. */
const antigensIn = (world: World, entry: Dose): readonly Antigen[] =>
  'antigens' in entry ? entry.antigens : CONTENTS.get(world.get(`product:${entry.line}`)!)!;

/** Two different live vaccines are two products whose antigen sets differ (QUESTIONS.md, P1). */
const sameVaccine = (a: readonly Antigen[], b: readonly Antigen[]) => a.join() === b.join();

/** The rules that can touch the case's doses, in the knowledge base's order: each vaccine's, and P1 when there are two. */
function rulesFor(entries: readonly Dose[], rules: Rules): RuleRef[] {
  const { R2, R3, R4, R7, P1, P2, P3, P4, P5 } = rules;
  const read = entries.filter((entry) => 'antigens' in entry);
  // An unsupported entry could hold any vaccine, so every vaccine's rules apply, and P1 once there is another entry.
  const open = read.length < entries.length;
  const has = (antigens: readonly Antigen[]) => open || read.some((entry) => entry.antigens.some((antigen) => antigens.includes(antigen)));
  const twoVaccines = (open && entries.length > 1) || read.some((entry) => read.some((other) => !sameVaccine(entry.antigens, other.antigens)));
  const used = new Set<string>(
    [...(has(R2.antigens) ? [R2, R7, P2, P3, P5] : []), ...(has(R3.antigens) ? [R3, R4, P2, P3, P4, P5] : []), ...(twoVaccines ? [P1] : [])].map(
      (rule) => rule.key.id,
    ),
  );
  return Object.values(rules).flatMap((rule) => (used.has(rule.key.id) ? [rule.key] : []));
}

const lineNumber = (line: LineId) => Number(line.slice('S1-L'.length));
const byLine = (a: LineId, b: LineId) => lineNumber(a) - lineNumber(b);
/** Escalates the case, naming the lines at fault and keeping every verified entry. */
const escalate = (reason: EngineReason, entries: readonly Entry[], atFault: readonly Entry[]): Escalated => ({
  kind: 'escalated',
  reason,
  lines: [...new Set(atFault.map((entry) => entry.line))].sort(byLine),
  entries,
});

/**
 * One dimension per entry with more than one reading, one per unsupported entry, and one per proposed rule evaluated
 * (ADR 0002).
 */
const dimensionsOf = (
  entries: readonly Dose[],
  evaluated: readonly RuleRef[],
  rules: Rules,
  approved: ReadonlySet<string>,
  answered: ReadonlyMap<LineId, IsoDate>,
  conflicts: readonly ProposedLink[],
): Dimension[] => [
  // An answered date keeps only the reading the nurse gave, as an approved rule keeps only its in-force reading.
  ...entries
    .filter((entry) => entry.readings.length > 1)
    .map((entry): Dimension => {
      const answer = answered.get(entry.line);
      return { id: `date:${entry.line}`, readings: answer === undefined ? entry.readings : [answer] };
    }),
  ...entries.flatMap((entry): Dimension[] => ('antigens' in entry ? [] : [{ id: `product:${entry.line}`, readings: [...CONTENTS.keys()] }])),
  ...proposedOf(rules)
    .filter((rule) => evaluated.includes(rule.key))
    .map((rule): Dimension => ({ id: dimensionOf(rule), readings: approved.has(rule.key.id) ? [IN_FORCE] : [IN_FORCE, 'out of force'] })),
  // Spec 008 decision 2: a conflict pair is two separate doses, or one dose whose date no rule decides.
  ...conflicts.map((pair): Dimension => ({ id: linkOf(pair), readings: [SEPARATE, ONE_DOSE] })),
];

/** An entry's date in a world: the reading pinned there, or its only reading. */
const dateIn = (world: World, entry: Dose): IsoDate => world.get(`date:${entry.line}`) ?? entry.readings[0];
function dimensionOf(rule: Proposed): DimensionId {
  return `rule:${rule.key.id}`;
}
const inForce = (world: World, rule: Proposed) => world.get(dimensionOf(rule)) === IN_FORCE;
const daysBetween = (from: IsoDate, to: IsoDate) => (Date.parse(to) - Date.parse(from)) / DAY_MS;

/**
 * A dose's outcome in one world: the rules that decided it, the interval it was measured over, the other doses it turned
 * on (those that completed the series, or undecided ones), and the proposed rules whose reading could have changed it.
 */
type Judged = {
  readonly outcome: Outcome;
  readonly rules: readonly RuleRef[];
  readonly interval?: Interval;
  readonly lines?: readonly LineId[];
  readonly consulted: readonly DimensionId[];
  /** What it consulted, and what every earlier dose in its walk consulted: the series state it was judged in rests on those. */
  readonly relied: readonly DimensionId[];
};

/**
 * One possible state of the series in a world: the doses counted so far, the previous dose and the outcome it took, and
 * the linked lines that are not the dose in this state (spec 008 decision 2).
 */
type Series = { readonly counted: readonly Dose[]; readonly previous?: Dose; readonly previousOutcome?: Outcome; readonly notTheDose: readonly LineId[] };

/** Walks one antigen's doses in a world, in date order (ties in line order), under its approved and proposed rules. */
function walk(
  antigen: Antigen,
  entries: readonly Dose[],
  world: World,
  child: Child,
  travel: readonly LineId[],
  rules: Rules,
  conflicts: readonly ProposedLink[],
): Map<LineId, Judged> {
  const { R2, R3, R4, R7, P1, P2, P3, P4, P5 } = rules;
  const doses = entries.filter((entry) => antigensIn(world, entry).includes(antigen));
  const ordered = [...doses].sort((a, b) => dateIn(world, a).localeCompare(dateIn(world, b)) || byLine(a.line, b.line));
  const judged = new Map<LineId, Judged>();
  // An undecided dose may yet count or not, so each one forks the series and later doses are judged in both states.
  let states: readonly Series[] = [{ counted: [], notTheDose: [] }];
  // What forked the series, so a later dose the states disagree on cites it: P4 for an undecided dose, the policy for a link.
  const forkedBy = new Map<DimensionId, RuleRef>();
  // A link is live only in the worlds whose dates make its pair a conflict (spec 008 decision 1).
  const dated = (line: LineId) =>
    dateIn(
      world,
      entries.find((entry) => entry.line === line)!,
    );
  const oneDose = conflicts.filter((pair) => world.get(linkOf(pair)) === ONE_DOSE && conflictOn(dated(pair[0]), dated(pair[1])));
  const undecided: LineId[] = [];
  const relied = new Set<DimensionId>();
  const age = (months: number) => addPeriod(child.dob, months, 'months');
  const varicella = R3.antigens.some((covered) => covered === antigen);
  const minimum = varicella ? R4 : R2;
  for (const dose of ordered) {
    const date = dateIn(world, dose);
    const consulted: DimensionId[] = [];
    // Varicella's band is the age on the dose date (QUESTIONS.md, age bands): R3 under 13, R4 from 13.
    const varicellaUnder13 = varicella && date < addPeriod(child.dob, R3.belowAgeYears, 'years');
    const series = varicellaUnder13 ? R3 : minimum;
    /** The dose measured from an earlier one, under its series rule's minimum interval. */
    const measured = (baseline: Dose, days: number): Omit<Judged, 'consulted' | 'relied'> => {
      const interval = { from: baseline.line, days };
      if (varicellaUnder13) {
        if (addPeriod(dateIn(world, baseline), R3.intervalMonths, 'months') <= date) return { outcome: 'counts', rules: [R3.key], interval };
        // Under 3 months no approved rule judges a past dose 2 under 13 (decision 2): only P4 does, inside R3's band.
        consulted.push(dimensionOf(P4));
        if (!inForce(world, P4)) return { outcome: 'undecided', rules: [R3.key, P4.key], interval };
        return { outcome: days >= P4.minIntervalDays ? 'counts' : 'does_not_count', rules: [R3.key, P4.key], interval };
      }
      // P2's grace judges past doses only (QUESTIONS.md): a planned dose keeps the full minimum.
      const grace = !('planned' in dose) && P2.graceFor.some((id) => id === minimum.key.id) ? P2.graceDays : 0;
      if (days >= minimum.minIntervalDays - grace && days < minimum.minIntervalDays) consulted.push(dimensionOf(P2));
      const required = minimum.minIntervalDays - (inForce(world, P2) ? grace : 0);
      return { outcome: days >= required ? 'counts' : 'does_not_count', rules: [minimum.key], interval };
    };
    const judge = ({ counted, previous, previousOutcome }: Series): Omit<Judged, 'consulted' | 'relied'> => {
      const lastCounted = counted.at(-1);
      // Decision 1: a same-day duplicate of a dose that was not rejected is 0 days from it, judged before the series count.
      if (previous !== undefined && dateIn(world, previous) === date && previousOutcome !== 'does_not_count') return measured(previous, 0);
      if (counted.length >= 2) return { outcome: 'extraneous', rules: [series.key], lines: counted.map((entry) => entry.line) };
      // R7's band is its own source's "6 to 11 months", up to the day before 12 months; P3 never moves it.
      const travelDose =
        R7.antigens.some((covered) => covered === antigen) && travel.includes(dose.line) && date >= age(R7.fromAgeMonths) && date < age(R7.toAgeMonths + 1);
      if (travelDose) return { outcome: 'does_not_count', rules: [R7.key] };
      if (date < age(P3.minAgeMonths)) {
        consulted.push(dimensionOf(P3));
        if (inForce(world, P3)) return { outcome: 'does_not_count', rules: [P3.key] };
      }
      // P1: a different live vaccine on an earlier day, under 28 days before, with no grace (F1).
      const blocks = (other: Dose) =>
        antigensIn(world, other).length > 0 &&
        !sameVaccine(antigensIn(world, other), antigensIn(world, dose)) &&
        dateIn(world, other) < date &&
        daysBetween(dateIn(world, other), date) < P1.minIntervalDays;
      const liveBefore = (excluded: readonly LineId[] = []) => entries.find((other) => !excluded.includes(other.line) && blocks(other));
      const conflict = liveBefore();
      if (conflict !== undefined) {
        consulted.push(dimensionOf(P1));
        // In the one-dose reading one line of each pair is no dose, so P1 decides only if it holds for every joint choice
        // of which line is the dose (code review of spec 008 PR B finding 1, PR C finding 1). Pairs may share a line, so a
        // choice counts only if it leaves exactly one dose of every pair (PR C re-review). At index k, a choice holds the
        // line of pair k that is not the dose.
        const choices = oneDose
          .reduce<LineId[][]>((sets, pair) => sets.flatMap((set) => pair.map((notTheDose) => [...set, notTheDose])), [[]])
          .filter((excluded) => oneDose.every((pair) => pair.filter((line) => excluded.includes(line)).length === 1));
        const blocked = choices.map((excluded) => liveBefore(excluded) !== undefined);
        // Three or more lines read as one dose leave no such choice, so which of them is the dose is unknown; unless a
        // line outside the pairs meets P1, the dose is held (coordinator decision on the PR C re-review).
        if (inForce(world, P1) && choices.length === 0 && liveBefore(oneDose.flat()) === undefined) {
          const involved = oneDose.filter((pair) => pair.some((line) => blocks(entries.find((entry) => entry.line === line)!)));
          consulted.push(...involved.map(linkOf));
          return { outcome: 'undecided', rules: [P1.key, POLICIES['possible-same-dose'].key], lines: involved.flat() };
        }
        if (inForce(world, P1) && new Set(blocked).size > 1) {
          // The pairs that two choices P1 disagrees on differ in, keeping only the smallest such sets: alone, a pair that
          // shares a line can't change without its neighbour, and a pair that never matters is left out.
          const differences = choices.flatMap((one, i) =>
            choices.flatMap((other, j) => (blocked[i] && !blocked[j] ? [oneDose.filter((_, k) => one[k] !== other[k])] : [])),
          );
          const smallest = differences.filter(
            (difference) => !differences.some((smaller) => smaller.length < difference.length && smaller.every((pair) => difference.includes(pair))),
          );
          const open = oneDose.filter((pair) => smallest.some((difference) => difference.includes(pair)));
          consulted.push(...open.map(linkOf));
          return { outcome: 'undecided', rules: [P1.key, POLICIES['possible-same-dose'].key], lines: open.flat() };
        }
        if (inForce(world, P1))
          return { outcome: 'does_not_count', rules: [P1.key], interval: { from: conflict.line, days: daysBetween(dateIn(world, conflict), date) } };
      }
      // P5 in force measures from the previous dose, counted or not (CDSi); out of force, from the last dose that counted.
      if (previous !== lastCounted) consulted.push(dimensionOf(P5));
      const baseline = inForce(world, P5) ? previous : lastCounted;
      if (baseline === undefined) return { outcome: 'counts', rules: [series.key] };
      return measured(baseline, daysBetween(dateIn(world, baseline), date));
    };
    /** The states after this dose takes an outcome in a state: an undecided one forks into counted and not. */
    const advance = (state: Series, outcome: Outcome): Series[] => {
      const after = { ...state, previous: dose };
      if (outcome === 'counts') return [{ ...after, counted: [...state.counted, dose], previousOutcome: outcome }];
      if (outcome !== 'undecided') return [{ ...after, previousOutcome: outcome }];
      return [
        { ...after, counted: [...state.counted, dose], previousOutcome: 'counts' },
        { ...after, previousOutcome: 'does_not_count' },
      ];
    };
    const pair = oneDose.find((linked) => linked.includes(dose.line));
    let next: Series[];
    if (pair !== undefined) {
      // Spec 008 decision 2: the pair is one dose on one of its dates, never both and never neither, and no rule decides
      // which, so the line is undecided and the series forks on which line is the dose.
      const partner = pair[0] === dose.line ? pair[1] : pair[0];
      const link = linkOf(pair);
      const policy = POLICIES['possible-same-dose'].key;
      consulted.push(link);
      forkedBy.set(link, policy);
      next = states.flatMap((state) => {
        if (state.notTheDose.includes(dose.line)) return [state];
        const asTheDose = judge(state);
        if (asTheDose.outcome === 'undecided') forkedBy.set(dimensionOf(P4), P4.key);
        const taken = advance(state, asTheDose.outcome);
        if (state.notTheDose.includes(partner)) return taken;
        return [
          ...taken.map((taking) => ({ ...taking, notTheDose: [...taking.notTheDose, partner] })),
          { ...state, notTheDose: [...state.notTheDose, dose.line] },
        ];
      });
      for (const id of consulted) relied.add(id);
      judged.set(dose.line, { outcome: 'undecided', rules: [policy], lines: [...pair], consulted, relied: [...relied] });
      undecided.push(dose.line);
    } else {
      const outcomes = states.map(judge);
      const [first] = outcomes;
      const agreed = outcomes.every(({ outcome }) => outcome === first!.outcome);
      // If the series states disagree, the dose turns on how the fork before it is settled: P4 for an undecided dose,
      // possible-same-dose for a link.
      if (!agreed) consulted.push(...forkedBy.keys());
      for (const id of consulted) relied.add(id);
      judged.set(
        dose.line,
        agreed
          ? { ...first!, consulted, relied: [...relied] }
          : { outcome: 'undecided', rules: [...new Set(forkedBy.values())], lines: [...undecided], consulted, relied: [...relied] },
      );
      if (outcomes.some(({ outcome, rules }) => outcome === 'undecided' && rules.some((rule) => rule.id === P4.key.id))) forkedBy.set(dimensionOf(P4), P4.key);
      // An undecided dose P1 left to a link forks the series on that link.
      for (const pair of oneDose)
        if (outcomes.some(({ outcome, lines }) => outcome === 'undecided' && pair.every((line) => lines?.includes(line))))
          forkedBy.set(linkOf(pair), POLICIES['possible-same-dose'].key);
      next = states.flatMap((state, index) => advance(state, outcomes[index]!.outcome));
      if (outcomes.some(({ outcome }) => outcome === 'undecided')) undecided.push(dose.line);
    }
    const key = (state: Series) =>
      `${state.counted.map((entry) => entry.line).join()} ${state.previous?.line} ${state.previousOutcome} ${state.notTheDose.join()}`;
    states = [...new Map(next.map((state) => [key(state), state])).values()];
  }
  return judged;
}

/**
 * Compares a dose's outcome across worlds: settled when they agree, otherwise needs_review with its splitting dimensions.
 * The trace names only the dimensions that split it or could have decided it: the rules consulted and its lines' dates.
 */
function verdictOf(
  line: LineId,
  antigen: Antigen,
  worlds: readonly World[],
  judgedIn: (world: World) => Judged,
  because: Omit<Because, 'dimensions'>,
): Verdict {
  const outcomeIn = (world: World) => judgedIn(world).outcome;
  const split = splitBy(worlds, outcomeIn);
  const traced = new Set([
    ...split,
    ...worlds.flatMap((world) => judgedIn(world).consulted),
    ...because.lines.flatMap((used): DimensionId[] => [`date:${used}`, `product:${used}`]),
  ]);
  const dimensions = [...worlds[0]!.keys()].filter((id) => traced.has(id));
  const [first, ...rest] = split;
  if (first === undefined) {
    const status = outcomeIn(worlds[0]!);
    if (status === 'undecided') throw new Error(`${line} ${antigen} is undecided in every world: the proposed rule that decides it has no dimension`);
    return { line, antigen, because: { ...because, dimensions }, status };
  }
  const alternatives = split.flatMap((dimension) =>
    [...new Set(worlds.map((world) => world.get(dimension)!))].map((reading): Alternative => {
      const judged = worlds.filter((world) => world.get(dimension) === reading).map(judgedIn);
      const intervals = new Map(judged.flatMap(({ interval }) => (interval ? [[`${interval.from} ${interval.days}`, interval]] : [])));
      return {
        dimension,
        reading,
        outcomes: [...new Set(judged.map(({ outcome }) => outcome))].sort(),
        intervals: [...intervals.values()].sort((a, b) => byLine(a.from, b.from) || a.days - b.days),
      };
    }),
  );
  return { line, antigen, because: { ...because, dimensions }, status: 'needs_review', splitBy: [first, ...rest], alternatives };
}

/** A verdict a link splits is held under possible-same-dose, as a plan is, even where no world's walk cited it (spec 008). */
const heldByLink = (verdict: Verdict) => 'splitBy' in verdict && verdict.splitBy.some((id) => id.startsWith('link:'));
const cite = (rules: readonly RuleRef[], rule: RuleRef) =>
  [...new Map([...rules, rule].map((cited) => [cited.id, cited])).values()].sort((a, b) => a.id.localeCompare(b.id));

/** An approved alias reads its entries as its product (ADR 0011), so they are judged as doses and lose their product dimension. */
const readWith =
  (approved: ReadonlySet<string>) =>
  (entry: Entry): Entry => {
    if ('antigens' in entry || entry.awaitingApproval === undefined || !approved.has(entry.awaitingApproval.id)) return entry;
    const alias = Object.values(ALIASES).find(({ key }) => key.id === entry.awaitingApproval!.id)!;
    const product = PRODUCTS[alias.product.id];
    return {
      line: entry.line,
      product: product.key,
      alias: entry.awaitingApproval,
      antigens: product.antigens,
      readings: entry.readings,
      ...(entry.recorder !== undefined && { recorder: entry.recorder }),
    };
  };

/** Whether an entry is the dose, or comes before it in some world's walk order (date, then line), so it can change its verdict. */
const mayPrecede = (entry: Entry, dose: Entry) =>
  entry.line === dose.line ||
  entry.readings.some((reading) => dose.readings.some((date) => reading < date || (reading === date && byLine(entry.line, dose.line) < 0)));

export function assess(
  verified: readonly Entry[],
  child: Child,
  travel: readonly LineId[],
  answers: readonly Answer[],
  { rules, approvals }: Knowledge,
): Assessment {
  const { R3, R7, P3, P5 } = rules;
  // A record pins its item only at the item's current version, so a stale one passed in memory pins nothing (ADR 0011).
  const current = [...proposedOf(rules), ...Object.values(ALIASES)].map(({ key }) => key);
  const pinning = approvals.filter(({ item }) => current.some(({ id, version }) => id === item.id && version === item.version));
  const approved = new Set(pinning.map(({ item }) => item.id));
  const entries = verified.map(readWith(approved));
  const answered = new Map(answers.flatMap(({ line, reading }) => (reading === "I don't know" ? [] : [[line, reading] as const])));
  // The entries an approved alias read: another content could change the verdict of the entry itself, or of a dose it
  // comes before in some world's walk order (date, then line).
  const aliasRead = verified.filter(
    (entry): entry is UnsupportedEntry => !('antigens' in entry) && entry.awaitingApproval !== undefined && approved.has(entry.awaitingApproval.id),
  );
  // The NCIS covers birth to age 17 (QUESTIONS.md).
  if (child.visit >= addPeriod(child.dob, 18, 'years')) return escalate('outside_ncis_ages', entries, entries);
  // A reading the child's dates rule out is a data error, never dropped, so it can't resolve an ambiguity silently.
  const impossible = entries.filter((entry) => entry.readings.some((reading) => reading < child.dob || reading > child.visit));
  if (impossible.length > 0) return escalate('outside_child_dates', entries, impossible);

  const rulesEvaluated = rulesFor(entries, rules);
  // The detector reads each entry's dates after answers, as the walk does (spec 008 decision 1).
  const { conflicts } = possibleSameDose(entries.map((entry) => (answered.has(entry.line) ? { ...entry, readings: [answered.get(entry.line)!] } : entry)));
  const dimensions = dimensionsOf(entries, rulesEvaluated, rules, approved, answered, conflicts);
  // The pairs some reading could make a conflict: an answer about either line creates or removes the link, and an
  // approval that read either line's product created it, so both belong in each line's trace (PR C review, finding 2).
  const linkable = possibleSameDose(entries).conflicts;
  const linkedTo = (entry: Entry, dose: Entry) => linkable.some((pair) => pair.includes(entry.line) && pair.includes(dose.line));
  const worlds = worldsOf(dimensions);
  if (worlds === 'too many')
    return escalate(
      'too_many_worlds',
      entries,
      // Every line that contributed a dimension: an ambiguous date, an unsupported entry's content, or a conflict pair.
      entries.filter((entry) => entry.readings.length > 1 || !('antigens' in entry) || conflicts.some((pair) => pair.includes(entry.line))),
    );

  const antigens = [...rules.R2.antigens, ...R3.antigens];
  const walksOf = new Map(
    antigens.map((antigen) => [antigen, new Map(worlds.map((world) => [world, walk(antigen, entries, world, child, travel, rules, conflicts)]))]),
  );
  const verdicts = antigens.flatMap((antigen) => {
    // Only read entries get verdicts; an unsupported entry is reported as such and judged only as other doses' evidence.
    const doses = entries.filter((entry): entry is ReadEntry => 'antigens' in entry && entry.antigens.includes(antigen));
    const walks = walksOf.get(antigen)!;
    return doses.map((dose) => {
      const judgedIn = (world: World) => walks.get(world)!.get(dose.line)!;
      const judged = worlds.map(judgedIn);
      const because = {
        rules: [...new Map(judged.flatMap(({ rules }) => rules.map((rule) => [rule.id, rule] as const))).values()].sort((a, b) => a.id.localeCompare(b.id)),
        lines: [...new Set([dose.line, ...judged.flatMap(({ interval, lines }) => [...(interval ? [interval.from] : []), ...(lines ?? [])])])].sort(byLine),
        product: dose.product,
        alias: dose.alias,
        // R7 is decided by the nurse's answer that this dose was given for travel, so the trace names that input.
        ...(judged.some(({ rules }) => rules.some((rule) => rule.id === R7.key.id)) && { travel: [dose.line] }),
        // An age decided it: varicella's band (R3 or R4), R7's months, or P3's first birthday, all from the birth date.
        ...((R3.antigens.some((covered) => covered === antigen) ||
          judged.some(({ rules, consulted }) => rules.some((rule) => rule.id === R7.key.id) || consulted.includes(dimensionOf(P3)))) && {
          child: ['dob'] as const,
        }),
      };
      const verdict = verdictOf(dose.line, antigen, worlds, judgedIn, because);
      // A verdict relies on a rule approval its walk consulted, and on an alias approval or an answer that pinned the dose
      // itself or an entry ahead of it in walk order, since that entry's other contents or dates could have changed it.
      const used = pinning
        .filter(
          ({ item }) =>
            judged.some(({ relied }) => relied.some((id) => id === `rule:${item.id}`)) ||
            aliasRead.some((entry) => entry.awaitingApproval!.id === item.id && (mayPrecede(entry, dose) || linkedTo(entry, dose))),
        )
        .map(({ item }) => item)
        .sort((a, b) => a.id.localeCompare(b.id));
      const pinned = entries
        .filter((entry) => answered.has(entry.line) && entry.readings.length > 1 && (mayPrecede(entry, dose) || linkedTo(entry, dose)))
        .map((entry) => ({ line: entry.line, reading: answered.get(entry.line)! }));
      return {
        ...verdict,
        because: {
          ...verdict.because,
          rules: heldByLink(verdict) ? cite(verdict.because.rules, POLICIES['possible-same-dose'].key) : verdict.because.rules,
          ...(used.length > 0 && { approvals: used }),
          ...(pinned.length > 0 && { answers: pinned }),
        },
      };
    });
  });
  verdicts.sort((a, b) => byLine(a.line, b.line));
  /**
   * The planned dose must pass the walk itself (code review of PR 6, finding 2): it is added on its day as the next line,
   * judged in every world, with P1 now that it may be a second vaccine. The plan takes the first day from its earliest
   * date and the visit on which it counts in every world, and traces what held it back and what it was measured from.
   */
  const candidate: LineId = `S1-L${Math.max(0, ...entries.map((entry) => lineNumber(entry.line))) + 1}`;
  const settle = (draft: DueDraft): Draft => {
    const antigens = rules.R2.antigens.some((covered) => covered === draft.antigen) ? rules.R2.antigens : R3.antigens;
    const start = draft.earliest > child.visit ? draft.earliest : child.visit;
    // Every failure, in any world, on a day tried before the day found: each ruled out an earlier day, so together they
    // set the date (re-review 2 of PR 6). Conservative by design: a blocker later lifted is still traced. Kept once per
    // traced content, so a long search over many worlds holds only the distinct blockers.
    const blockers = new Map<string, Judged>();
    // Q9 offers separate MMR and VAR through age 17 (R5): a dose first possible later is outside the schedule.
    const end = addPeriod(child.dob, rules.R5.separateMaxAgeYears + 1, 'years');
    const review = (cited: readonly RuleRef[]): Draft => ({
      antigen: draft.antigen,
      status: 'needs_review',
      splitBy: [],
      because: { ...draft.because, rules: [...draft.because.rules, ...cited].sort((a, b) => a.id.localeCompare(b.id)) },
    });
    for (let day = start; day < end; day = addPeriod(day, 1, 'days')) {
      const tried: Dose[] = [...entries, { line: candidate, readings: [day], antigens, planned: true }];
      const triedWorlds = worldsOf(dimensionsOf(tried, rulesFor(tried, rules), rules, approved, answered, conflicts));
      // The planned vaccine can add P1's dimension; past the cap the day can't be checked, so a person decides it.
      if (triedWorlds === 'too many') return review([]);
      const judged = triedWorlds.map((world) => walk(draft.antigen, tried, world, child, travel, rules, conflicts).get(candidate)!);
      const failed = judged.filter(({ outcome }) => outcome !== 'counts');
      for (const blocker of failed) blockers.set(JSON.stringify([blocker.rules, blocker.interval?.from, blocker.lines, blocker.relied]), blocker);
      if (failed.length > 0) continue;
      const held = [...blockers.values()];
      const lines = [...held, ...judged].flatMap(({ interval, lines }) => [...(interval ? [interval.from] : []), ...(lines ?? [])]);
      const traced = new Set([
        ...draft.because.dimensions,
        ...[...held, ...judged].flatMap(({ relied }) => relied),
        ...lines.flatMap((used) => [`date:${used}`, `product:${used}`]),
      ]);
      const dimensions = [...triedWorlds[0]!.keys()].filter((id) => traced.has(id));
      // The approvals and answers that pinned a traced dimension, or read a dose the plan rests on, chose its baseline.
      const approvals = pinning
        .filter(
          ({ item }) =>
            dimensions.some((id) => id === `rule:${item.id}`) ||
            aliasRead.some((entry) => entry.awaitingApproval!.id === item.id && lines.includes(entry.line)),
        )
        .map(({ item }) => item)
        .sort((a, b) => a.id.localeCompare(b.id));
      // In entry order, so the trace doesn't depend on the order the answers were given in.
      const pinned = entries.flatMap(({ line }) => (answered.has(line) && dimensions.includes(`date:${line}`) ? [{ line, reading: answered.get(line)! }] : []));
      const cited = [
        ...draft.because.rules,
        ...held.flatMap(({ rules }) => rules),
        ...proposedOf(rules).flatMap((rule) => (dimensions.includes(dimensionOf(rule)) ? [rule.key] : [])),
      ];
      return {
        ...draft,
        earliest: day === start ? draft.earliest : day,
        because: {
          ...draft.because,
          rules: [...new Map(cited.map((rule) => [rule.id, rule])).values()].sort((a, b) => a.id.localeCompare(b.id)),
          lines: [...new Set([...draft.because.lines, ...lines])].filter((used) => used !== candidate).sort(byLine),
          dimensions,
          ...(approvals.length > 0 && { approvals }),
          ...(pinned.length > 0 && { answers: pinned }),
        },
      };
    }
    return review([rules.R5.key]);
  };
  const drafts = antigens.map((antigen) => {
    const walks = walksOf.get(antigen)!;
    const walkedIn = (world: World) =>
      [...walks.get(world)!].map(([line, { outcome }]) => ({
        line,
        date: dateIn(
          world,
          entries.find((entry) => entry.line === line)!,
        ),
        outcome,
      }));
    const draft = planFor(antigen, worlds, walkedIn, (world) => inForce(world, P5), child, rules);
    return draft.status === 'due' ? settle(draft) : draft;
  });
  const plan = offer(drafts, child, rules);
  return { kind: 'assessed', rulesEvaluated, entries, verdicts, plan };
}
