import type { DimensionId } from '../types.ts';

/** ADR 0002: real cases have few uncertain facts; above this many worlds the whole case escalates. */
const WORLD_CAP = 4096;

/** An uncertain fact and every reading of it (ADR 0002). */
export type Dimension = { readonly id: DimensionId; readonly readings: readonly string[] };

/** One reading of each dimension. */
export type World = ReadonlyMap<DimensionId, string>;

/** Every combination of readings, in dimension and reading order, or 'too many' above the cap. */
export function worldsOf(dimensions: readonly Dimension[]): readonly World[] | 'too many' {
  if (dimensions.reduce((count, { readings }) => count * readings.length, 1) > WORLD_CAP) return 'too many';
  return dimensions.reduce<World[]>(
    (worlds, { id, readings }) => worlds.flatMap((world) => readings.map((reading) => new Map(world).set(id, reading))),
    [new Map()],
  );
}

/** The dimensions that change the outcome on their own: some two worlds that differ only in that dimension disagree. */
export function splitBy(worlds: readonly World[], outcomeIn: (world: World) => string): DimensionId[] {
  const ids = [...(worlds[0]?.keys() ?? [])];
  return ids.filter((id) => {
    const outcomesByRest = new Map<string, Set<string>>();
    for (const world of worlds) {
      const rest = JSON.stringify([...world].filter(([other]) => other !== id));
      outcomesByRest.set(rest, (outcomesByRest.get(rest) ?? new Set()).add(outcomeIn(world)));
    }
    return [...outcomesByRest.values()].some((outcomes) => outcomes.size > 1);
  });
}
