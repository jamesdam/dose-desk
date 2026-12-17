import { createHash } from 'node:crypto';

/**
 * A seeded stream of draws, one per call: SHA-256 over `seed:stream:draw` (spec 007, Plan). Each draw's first 6 bytes
 * read as an integer, then modulo, so no float and no platform difference reaches the output. The modulo bias over
 * 2^48 is negligible for the small ranges drawn here.
 */
export function stream(seed: number, name: string) {
  let draw = 0;
  const below = (count: number) => createHash('sha256').update(`${seed}:${name}:${draw++}`).digest().readUIntBE(0, 6) % count;
  const pick = <T>(items: readonly T[]): T => {
    const item = items[below(items.length)];
    if (item === undefined) throw new Error(`Nothing to pick from in stream ${name}`);
    return item;
  };
  /** Fisher–Yates over a copy. */
  const shuffle = <T>(items: readonly T[]): T[] => {
    const shuffled = [...items];
    for (let last = shuffled.length - 1; last > 0; last--) {
      const other = below(last + 1);
      [shuffled[last], shuffled[other]] = [shuffled[other]!, shuffled[last]!];
    }
    return shuffled;
  };
  return { below, pick, shuffle };
}
