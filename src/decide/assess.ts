import { R2 } from '../knowledge/rules.ts';
import type { Antigen, Assessment, Child, Entry, Escalated, IntervalReading, IsoDate, LineId, Outcome, Verdict } from '../types.ts';
import { addPeriod } from './calendar.ts';
import { splitBy, worldsOf, type Dimension, type World } from './worlds.ts';

const DAY_MS = 86_400_000;

const lineNumber = (line: LineId) => Number(line.slice('S1-L'.length));
const escalate = (reason: Escalated['reason'], entries: readonly Entry[]): Escalated => ({
  kind: 'escalated',
  reason,
  lines: [...new Set(entries.map((entry) => entry.line))].sort((a, b) => lineNumber(a) - lineNumber(b)),
});

/** One dimension per entry with more than one reading (ADR 0002). */
const dimensionsOf = (entries: readonly Entry[]): Dimension[] =>
  entries.filter((entry) => entry.readings.length > 1).map((entry) => ({ id: `date:${entry.line}`, readings: entry.readings }));

/** An entry's date in a world: the reading pinned there, or its only reading. */
const dateIn = (world: World, entry: Entry): IsoDate => world.get(`date:${entry.line}`) ?? entry.readings[0];

/** In a world, the pair in date order: the first is a baseline (decision 2), the second is judged by R2. */
function inOrder([a, b]: readonly [Entry, Entry], world: World): [earlier: Entry, later: Entry] {
  return dateIn(world, a) <= dateIn(world, b) ? [a, b] : [b, a];
}

function judge(antigen: Antigen, pair: readonly [Entry, Entry], worlds: readonly World[]): Verdict {
  const [earlier, later] = inOrder(pair, worlds[0]!);
  const intervalIn = (world: World) => (Date.parse(dateIn(world, later)) - Date.parse(dateIn(world, earlier))) / DAY_MS;
  const outcomeIn = (world: World): Outcome => (intervalIn(world) >= R2.minIntervalDays ? 'counts' : 'does_not_count');
  // Each reading item names the pair's ambiguous entry, or the later dose when neither is ambiguous.
  const shown = pair.find((entry) => entry.readings.length > 1) ?? later;
  const readings = worlds.map((world): IntervalReading => ({
    line: shown.line,
    date: dateIn(world, shown),
    intervalDays: intervalIn(world),
    outcome: outcomeIn(world),
  }));
  const base = { line: later.line, antigen, previous: earlier.line, rule: R2.key };
  const split = splitBy(worlds, outcomeIn);
  if (split.length === 0) return { ...base, status: readings[0]!.outcome, readings };
  return { ...base, status: 'needs_review', splitBy: split, readings };
}

export function assess(entries: readonly Entry[], child: Child): Assessment {
  // The NCIS covers birth to age 17 (QUESTIONS.md).
  if (child.visit >= addPeriod(child.dob, { years: 18 })) return escalate('outside_ncis_ages', entries);
  // A reading the child's dates rule out is a data error, never dropped, so it can't resolve an ambiguity silently.
  const impossible = entries.filter((entry) => entry.readings.some((reading) => reading < child.dob || reading > child.visit));
  if (impossible.length > 0) return escalate('outside_child_dates', impossible);

  const ambiguous = entries.filter((entry) => entry.readings.length > 1);
  const worlds = worldsOf(dimensionsOf(entries));
  if (worlds === 'too many') return escalate('too_many_worlds', ambiguous);
  if (ambiguous.length > 1) return escalate('too_many_ambiguous', ambiguous);

  // R2 is the only rule wired so far, so only the antigens it judges (MMR) are evaluated.
  const series = R2.antigens.map((antigen) => ({ antigen, doses: entries.filter((entry) => entry.antigens.includes(antigen)) }));
  // S1 judges only a single pair per antigen: which earlier dose a later interval is measured from,
  // and what two entries on one date mean, are open questions (QUESTIONS.md).
  const unsupported = series.filter(
    ({ doses }) => doses.length > 2 || (doses.length === 2 && worlds.some((world) => dateIn(world, doses[0]!) === dateIn(world, doses[1]!))),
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
  const reordered = pairs.filter(({ pair }) => new Set(worlds.map((world) => inOrder(pair, world)[0])).size > 1);
  if (reordered.length > 0)
    return escalate(
      'order_ambiguous',
      reordered.flatMap(({ pair }) => pair),
    );

  const verdicts = pairs.map(({ antigen, pair }) => judge(antigen, pair, worlds)).sort((a, b) => lineNumber(a.line) - lineNumber(b.line));
  return { kind: 'assessed', rulesEvaluated: [R2.key], entries, verdicts };
}
