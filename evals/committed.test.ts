import { join } from 'node:path';
import { expect, test } from 'vitest';
import { generated, tree } from './tree.ts';

// Spec 007 check 6: the committed set is what seed 7 generates, path for path and byte for byte, both ways, so a stale
// or missing file fails. Run in CI, this is the cross-platform proof of check 1.
test('data/generated and data/expected/generated hold exactly what seed 7 generates', async () => {
  const fresh = await generated(7);
  const prefixed = async (root: string, prefix: string) =>
    [...(await tree(join('data', ...root.split('/'))))].map(([path, bytes]) => [`${prefix}${path}`, bytes] as const);
  const committed = new Map([...(await prefixed('generated', 'generated/')), ...(await prefixed('expected/generated', 'expected/generated/'))]);
  expect([...committed.keys()].sort()).toEqual([...fresh.keys()]);
  for (const [path, bytes] of fresh) expect(committed.get(path)?.equals(bytes), path).toBe(true);
}, 30_000);
