import { R2 } from '../knowledge/rules.ts';
import type { Antigen, Assessment, Entry, IsoDate, LineId, Outcome, ReadingOutcome, Verdict } from '../types.ts';

const DAY_MS = 86_400_000;
const ANTIGENS: readonly Antigen[] = ['measles', 'mumps', 'rubella'];

const lineNumber = (line: LineId) => Number(line.slice('S1-L'.length));

/** One world per reading of the ambiguous date (ADR 0002); with no ambiguous date there is one world. */
type World = { readonly dimensionReading: IsoDate | undefined; readonly dateOf: (line: LineId) => IsoDate };

function worldsFor(entries: readonly Entry[], ambiguous: Entry | undefined): World[] {
  const settled = new Map(entries.map((entry) => [entry.line, entry.readings[0]]));
  const world = (reading: IsoDate | undefined): World => ({
    dimensionReading: reading,
    dateOf: (line) => (line === ambiguous?.line && reading ? reading : settled.get(line)!),
  });
  return ambiguous ? ambiguous.readings.map(world) : [world(undefined)];
}

function intervalOutcome(previous: IsoDate, date: IsoDate): Omit<ReadingOutcome, 'date'> {
  const intervalDays = (Date.parse(date) - Date.parse(previous)) / DAY_MS;
  return { intervalDays, outcome: intervalDays >= R2.minIntervalDays ? 'counts' : 'does_not_count' };
}

/** Each antigen's doses in date order; the first is a baseline (decision 2), every later one is judged against the one before. */
function dosePairs(entries: readonly Entry[], antigen: Antigen, world: World): [previous: Entry, current: Entry][] {
  const doses = entries.filter((entry) => entry.antigens.includes(antigen)).sort((a, b) => world.dateOf(a.line).localeCompare(world.dateOf(b.line)));
  return doses.slice(1).map((current, index) => [doses[index]!, current]);
}

export function assess(entries: readonly Entry[]): Assessment {
  const ambiguousEntries = entries.filter((entry) => entry.readings.length > 1);
  if (ambiguousEntries.length > 1) return { kind: 'escalated', reason: 'too_many_ambiguous', lines: ambiguousEntries.map((entry) => entry.line) };
  const [ambiguous] = ambiguousEntries;
  const worlds = worldsFor(entries, ambiguous);
  const [firstWorld] = worlds;

  const verdicts: Verdict[] = ANTIGENS.flatMap((antigen) =>
    dosePairs(entries, antigen, firstWorld!).map(([previous, current]): Verdict => {
      const pairsAgree = worlds.every((world) => dosePairs(entries, antigen, world).some(([p, c]) => p.line === previous.line && c.line === current.line));
      if (!pairsAgree) throw new Error(`Dose order for ${antigen} depends on how ${ambiguous?.line} is read; not handled before S2b`);
      const readings = worlds.map((world) => ({
        date: world.dimensionReading ?? world.dateOf(current.line),
        ...intervalOutcome(world.dateOf(previous.line), world.dateOf(current.line)),
      }));
      const outcomes = new Set<Outcome>(readings.map((reading) => reading.outcome));
      const base = { line: current.line, antigen, previous: previous.line, rule: R2.key };
      if (outcomes.size === 1) return { ...base, status: readings[0]!.outcome, readings: current.readings };
      return { ...base, status: 'needs_review', splitBy: [`date:${ambiguous!.line}`], readings };
    }),
  ).sort((a, b) => lineNumber(a.line) - lineNumber(b.line));

  return { kind: 'assessed', rulesEvaluated: [R2.key], entries, verdicts };
}
