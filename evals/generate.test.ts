import { mkdtemp, readdir, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { generate } from './generate.ts';

/** Every file under a directory, as sorted relative paths with their bytes. */
async function tree(root: string): Promise<Map<string, Buffer>> {
  const paths = (await readdir(root, { recursive: true, withFileTypes: true })).filter((entry) => entry.isFile());
  const relative = paths.map((entry) => join(entry.parentPath, entry.name).slice(root.length + 1)).sort();
  return new Map(await Promise.all(relative.map(async (path) => [path, await readFile(join(root, path))] as const)));
}

async function generated(seed: number): Promise<Map<string, Buffer>> {
  const out = await mkdtemp(join(tmpdir(), 'generated-'));
  await generate(seed, out);
  return tree(out);
}

// Spec 007 check 1: the same seed gives the same paths and bytes; another seed gives other cases.
test('a seed generates the same files twice, and another seed differs', async () => {
  const [first, second, other] = [await generated(7), await generated(7), await generated(8)];
  expect(first.size).toBeGreaterThan(0);
  expect([...second.keys()]).toEqual([...first.keys()]);
  for (const [path, bytes] of first) expect(second.get(path)?.equals(bytes), path).toBe(true);
  expect([...first].some(([path, bytes]) => !other.get(path)?.equals(bytes))).toBe(true);
});
