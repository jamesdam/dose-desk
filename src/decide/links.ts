import { POLICIES } from '../knowledge/policies.ts';
import type { Entry, ProposedLink, ReadEntry } from '../types.ts';

const DAY_MS = 86_400_000;
const lineNumber = (entry: Entry) => Number(entry.line.slice('S1-L'.length));

/**
 * Pairs of entries that may record one dose (spec 008 decision 1, proposed policy possible-same-dose): duplicates share an
 * antigen and a date reading; conflicts name one product on different dates inside the window, written by different
 * recorders. Only proposals: nothing is merged (invariant 5).
 */
export function possibleSameDose(entries: readonly Entry[]): { duplicates: ProposedLink[]; conflicts: ProposedLink[] } {
  const { windowDays } = POLICIES['possible-same-dose'];
  const read = entries.filter((entry): entry is ReadEntry => 'antigens' in entry).sort((a, b) => lineNumber(a) - lineNumber(b));
  const pairs = read.flatMap((first, index) => read.slice(index + 1).map((second) => [first, second] as const));
  const shareReading = ([a, b]: readonly [ReadEntry, ReadEntry]) => a.readings.some((reading) => b.readings.includes(reading));
  const duplicate = (pair: readonly [ReadEntry, ReadEntry]) => pair[0].antigens.some((antigen) => pair[1].antigens.includes(antigen)) && shareReading(pair);
  const conflict = (pair: readonly [ReadEntry, ReadEntry]) => {
    const [a, b] = pair;
    const insideWindow = a.readings.every((from) => b.readings.every((to) => Math.abs(Date.parse(to) - Date.parse(from)) / DAY_MS < windowDays));
    return a.product.id === b.product.id && a.recorder !== b.recorder && !shareReading(pair) && insideWindow;
  };
  const link = ([a, b]: readonly [ReadEntry, ReadEntry]): ProposedLink => [a.line, b.line];
  return { duplicates: pairs.filter(duplicate).map(link), conflicts: pairs.filter(conflict).map(link) };
}
