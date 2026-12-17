import { R2 } from '../knowledge/rules.ts';
import type { Antigen, Assessment, Entry, Escalated, IntervalReading, IsoDate, LineId, Verdict } from '../types.ts';

const DAY_MS = 86_400_000;

const lineNumber = (line: LineId) => Number(line.slice('S1-L'.length));
const escalate = (reason: Escalated['reason'], entries: readonly Entry[]): Escalated => ({
  kind: 'escalated',
  reason,
  lines: [...new Set(entries.map((entry) => entry.line))].sort((a, b) => lineNumber(a) - lineNumber(b)),
});

/** One world per reading of the pair's ambiguous entry (ADR 0002); with no ambiguous entry there is one world. */
type World = { readonly reading: { readonly line: LineId; readonly date: IsoDate } | undefined; readonly dateOf: (entry: Entry) => IsoDate };

function worldsFor(pair: readonly Entry[]): World[] {
  const ambiguous = pair.find((entry) => entry.readings.length > 1);
  if (!ambiguous) return [{ reading: undefined, dateOf: (entry) => entry.readings[0] }];
  return ambiguous.readings.map((date) => ({
    reading: { line: ambiguous.line, date },
    dateOf: (entry) => (entry === ambiguous ? date : entry.readings[0]),
  }));
}

/** In a world, the pair in date order: the first is a baseline (decision 2), the second is judged by R2. */
function inOrder([a, b]: readonly [Entry, Entry], world: World): [earlier: Entry, later: Entry] {
  return world.dateOf(a) <= world.dateOf(b) ? [a, b] : [b, a];
}

function judge(antigen: Antigen, pair: readonly [Entry, Entry]): Verdict {
  const worlds = worldsFor(pair);
  const [earlier, later] = inOrder(pair, worlds[0]!);
  const readings = worlds.map((world): IntervalReading => {
    const intervalDays = (Date.parse(world.dateOf(later)) - Date.parse(world.dateOf(earlier))) / DAY_MS;
    const outcome = intervalDays >= R2.minIntervalDays ? 'counts' : 'does_not_count';
    return { ...(world.reading ?? { line: later.line, date: world.dateOf(later) }), intervalDays, outcome };
  });
  const base = { line: later.line, antigen, previous: earlier.line, rule: R2.key };
  const first = readings[0]!;
  if (readings.every((reading) => reading.outcome === first.outcome)) return { ...base, status: first.outcome, readings };
  // Outcomes can differ only across readings of the ambiguous entry, which each item names.
  return { ...base, status: 'needs_review', splitBy: [`date:${first.line}`], readings };
}

export function assess(entries: readonly Entry[]): Assessment {
  const ambiguous = entries.filter((entry) => entry.readings.length > 1);
  if (ambiguous.length > 1) return escalate('too_many_ambiguous', ambiguous);

  // R2 is the only rule wired so far, so only the antigens it judges (MMR) are evaluated.
  const series = R2.antigens.map((antigen) => ({ antigen, doses: entries.filter((entry) => entry.antigens.includes(antigen)) }));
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
