import { R2 } from '../knowledge/rules.ts';
import type { Antigen, Assessment, Entry, Escalated, IsoDate, LineId, Outcome, Verdict } from '../types.ts';

const DAY_MS = 86_400_000;
const ANTIGENS: readonly Antigen[] = ['measles', 'mumps', 'rubella'];

const lineNumber = (line: LineId) => Number(line.slice('S1-L'.length));
const escalate = (reason: Escalated['reason'], entries: readonly Entry[]): Escalated => ({
  kind: 'escalated',
  reason,
  lines: [...new Set(entries.map((entry) => entry.line))].sort((a, b) => lineNumber(a) - lineNumber(b)),
});

/** One world per reading of the pair's ambiguous entry (ADR 0002); with no ambiguous entry there is one world. */
type World = { readonly reading: IsoDate | undefined; readonly dateOf: (entry: Entry) => IsoDate };

function worldsFor(pair: readonly Entry[]): World[] {
  const ambiguous = pair.find((entry) => entry.readings.length > 1);
  const world = (reading: IsoDate | undefined): World => ({ reading, dateOf: (entry) => (entry === ambiguous && reading ? reading : entry.readings[0]) });
  return ambiguous ? ambiguous.readings.map(world) : [world(undefined)];
}

/** In a world, the pair in date order: the first is a baseline (decision 2), the second is judged by R2. */
function inOrder([a, b]: readonly [Entry, Entry], world: World): [earlier: Entry, later: Entry] {
  return world.dateOf(a) <= world.dateOf(b) ? [a, b] : [b, a];
}

function judge(antigen: Antigen, pair: readonly [Entry, Entry]): Verdict {
  const worlds = worldsFor(pair);
  const [earlier, later] = inOrder(pair, worlds[0]!);
  const readings = worlds.map((world) => {
    const intervalDays = (Date.parse(world.dateOf(later)) - Date.parse(world.dateOf(earlier))) / DAY_MS;
    const outcome: Outcome = intervalDays >= R2.minIntervalDays ? 'counts' : 'does_not_count';
    return { date: world.reading ?? world.dateOf(later), intervalDays, outcome };
  });
  const base = { line: later.line, antigen, previous: earlier.line, rule: R2.key };
  const ambiguous = pair.find((entry) => entry.readings.length > 1);
  if (new Set(readings.map((reading) => reading.outcome)).size === 1) return { ...base, status: readings[0]!.outcome, readings: later.readings };
  return { ...base, status: 'needs_review', splitBy: [`date:${ambiguous!.line}`], readings };
}

export function assess(entries: readonly Entry[]): Assessment {
  const ambiguous = entries.filter((entry) => entry.readings.length > 1);
  if (ambiguous.length > 1) return escalate('too_many_ambiguous', ambiguous);

  const series = ANTIGENS.map((antigen) => ({ antigen, doses: entries.filter((entry) => entry.antigens.includes(antigen)) }));
  // S1 judges only a single pair per antigen: which earlier dose a later interval is measured from,
  // and what two entries on one date mean, are open questions (QUESTIONS.md).
  const unsupported = series.filter(
    ({ doses }) => doses.length > 2 || (doses.length === 2 && worldsFor(doses).some((world) => world.dateOf(doses[0]!) === world.dateOf(doses[1]!))),
  );
  if (unsupported.length > 0)
    return escalate(
      'series_unsupported',
      unsupported.flatMap(({ doses }) => doses),
    );

  const pairs = series.flatMap(({ antigen, doses }) => {
    const [first, second] = doses;
    return first && second ? [{ antigen, pair: [first, second] as const }] : [];
  });
  const reordered = pairs.filter(({ pair }) => new Set(worldsFor(pair).map((world) => inOrder(pair, world)[0])).size > 1);
  if (reordered.length > 0)
    return escalate(
      'order_ambiguous',
      reordered.flatMap(({ pair }) => pair),
    );

  const verdicts = pairs.map(({ antigen, pair }) => judge(antigen, pair)).sort((a, b) => lineNumber(a.line) - lineNumber(b.line));
  return { kind: 'assessed', rulesEvaluated: [R2.key], entries, verdicts };
}
