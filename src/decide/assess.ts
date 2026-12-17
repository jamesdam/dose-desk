import { P2, P3, P5, R2, R7 } from '../knowledge/rules.ts';
import type {
  Alternative,
  Antigen,
  Assessment,
  Because,
  Child,
  EngineReason,
  Entry,
  Escalated,
  Interval,
  IsoDate,
  LineId,
  Outcome,
  RuleRef,
  Verdict,
} from '../types.ts';
import { addPeriod } from './calendar.ts';
import { splitBy, worldsOf, type Dimension, type World } from './worlds.ts';

const DAY_MS = 86_400_000;
const IN_FORCE = 'in force';

/** The proposed rules that can change an MMR verdict; each is evaluated in force and out of force (ADR 0006). */
const PROPOSED = [P2, P3, P5] as const;
const RULES_EVALUATED: readonly RuleRef[] = [R2.key, R7.key, ...PROPOSED.map((rule) => rule.key)];

const lineNumber = (line: LineId) => Number(line.slice('S1-L'.length));
const byLine = (a: LineId, b: LineId) => lineNumber(a) - lineNumber(b);
/** Escalates the case, naming the lines at fault and keeping every verified entry. */
const escalate = (reason: EngineReason, entries: readonly Entry[], atFault: readonly Entry[]): Escalated => ({
  kind: 'escalated',
  reason,
  lines: [...new Set(atFault.map((entry) => entry.line))].sort(byLine),
  entries,
});

/** One dimension per entry with more than one reading, and one per proposed rule (ADR 0002). */
const dimensionsOf = (entries: readonly Entry[]): Dimension[] => [
  ...entries.filter((entry) => entry.readings.length > 1).map((entry): Dimension => ({ id: `date:${entry.line}`, readings: entry.readings })),
  ...PROPOSED.map((rule): Dimension => ({ id: `rule:${rule.key.id}`, readings: [IN_FORCE, 'out of force'] })),
];

/** An entry's date in a world: the reading pinned there, or its only reading. */
const dateIn = (world: World, entry: Entry): IsoDate => world.get(`date:${entry.line}`) ?? entry.readings[0];
const inForce = (world: World, rule: (typeof PROPOSED)[number]) => world.get(`rule:${rule.key.id}`) === IN_FORCE;
const daysBetween = (from: IsoDate, to: IsoDate) => (Date.parse(to) - Date.parse(from)) / DAY_MS;

/** A dose's outcome in one world, with the rule that decided it and the interval it was measured over. */
type Judged = { readonly outcome: Outcome; readonly rule: RuleRef; readonly interval?: Interval };

/** Walks one antigen's doses in a world, in date order (ties in line order), under R2 and R7 and the proposed rules. */
function walk(doses: readonly Entry[], world: World, child: Child, travel: readonly LineId[]): Map<LineId, Judged> {
  const ordered = [...doses].sort((a, b) => dateIn(world, a).localeCompare(dateIn(world, b)) || byLine(a.line, b.line));
  const judged = new Map<LineId, Judged>();
  let previous: Entry | undefined;
  let lastCounted: Entry | undefined;
  let counted = 0;
  const age = (months: number) => addPeriod(child.dob, months, 'months');
  for (const dose of ordered) {
    const date = dateIn(world, dose);
    // P5 in force measures from the previous dose, counted or not (CDSi); out of force, from the last dose that counted.
    const baseline = inForce(world, P5) ? previous : lastCounted;
    const judge = (): Judged => {
      // Decision 1: a same-day duplicate of a dose that was not rejected is 0 days from it, judged before the series count.
      if (previous !== undefined && dateIn(world, previous) === date && judged.get(previous.line)!.outcome !== 'does_not_count')
        return { outcome: 'does_not_count', rule: R2.key, interval: { from: previous.line, days: 0 } };
      if (counted >= 2) return { outcome: 'extraneous', rule: R2.key };
      // R7's band is its own source's "6 to 11 months", up to the day before 12 months; P3 never moves it.
      const travelDose = travel.includes(dose.line) && date >= age(R7.fromAgeMonths) && date < age(R7.toAgeMonths + 1);
      if (travelDose) return { outcome: 'does_not_count', rule: R7.key };
      if (date < age(P3.minAgeMonths) && inForce(world, P3)) return { outcome: 'does_not_count', rule: P3.key };
      if (baseline === undefined) return { outcome: 'counts', rule: R2.key };
      const minimum = R2.minIntervalDays - (inForce(world, P2) ? P2.graceDays : 0);
      const days = daysBetween(dateIn(world, baseline), date);
      return { outcome: days >= minimum ? 'counts' : 'does_not_count', rule: R2.key, interval: { from: baseline.line, days } };
    };
    const result = judge();
    judged.set(dose.line, result);
    previous = dose;
    if (result.outcome === 'counts') [lastCounted, counted] = [dose, counted + 1];
  }
  return judged;
}

/** Compares a dose's outcome across worlds: settled when they agree, otherwise needs_review with its splitting dimensions. */
function verdictOf(line: LineId, antigen: Antigen, worlds: readonly World[], judgedIn: (world: World) => Judged, because: Because): Verdict {
  const outcomeIn = (world: World) => judgedIn(world).outcome;
  const [split, ...rest] = splitBy(worlds, outcomeIn);
  if (split === undefined) return { line, antigen, because, status: outcomeIn(worlds[0]!) };
  const alternatives = [split, ...rest].flatMap((dimension) =>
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
  return { line, antigen, because, status: 'needs_review', splitBy: [split, ...rest], alternatives };
}

export function assess(entries: readonly Entry[], child: Child, travel: readonly LineId[]): Assessment {
  // The NCIS covers birth to age 17 (QUESTIONS.md).
  if (child.visit >= addPeriod(child.dob, 18, 'years')) return escalate('outside_ncis_ages', entries, entries);
  // A reading the child's dates rule out is a data error, never dropped, so it can't resolve an ambiguity silently.
  const impossible = entries.filter((entry) => entry.readings.some((reading) => reading < child.dob || reading > child.visit));
  if (impossible.length > 0) return escalate('outside_child_dates', entries, impossible);

  const dimensions = dimensionsOf(entries);
  const worlds = worldsOf(dimensions);
  if (worlds === 'too many')
    return escalate(
      'too_many_worlds',
      entries,
      entries.filter((entry) => entry.readings.length > 1),
    );

  // Only the MMR antigens are judged until varicella's rules are wired (spec 003, decision 4).
  const verdicts = R2.antigens.flatMap((antigen) => {
    const doses = entries.filter((entry) => entry.antigens.includes(antigen));
    const walks = new Map(worlds.map((world) => [world, walk(doses, world, child, travel)]));
    return doses.map((dose) => {
      const judgedIn = (world: World) => walks.get(world)!.get(dose.line)!;
      const judged = worlds.map(judgedIn);
      const because: Because = {
        rules: [...new Map(judged.map(({ rule }) => [rule.id, rule])).values()].sort((a, b) => a.id.localeCompare(b.id)),
        lines: [...new Set([dose.line, ...judged.flatMap(({ interval }) => (interval ? [interval.from] : []))])].sort(byLine),
        product: dose.product,
        dimensions: dimensions.map((dimension) => dimension.id),
      };
      return verdictOf(dose.line, antigen, worlds, judgedIn, because);
    });
  });
  verdicts.sort((a, b) => byLine(a.line, b.line));
  return { kind: 'assessed', rulesEvaluated: RULES_EVALUATED, entries, verdicts };
}
