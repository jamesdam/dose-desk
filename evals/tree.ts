import { mkdtemp, readdir, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, relative, sep } from 'node:path';
import { randomUUID } from 'node:crypto';
import { generate } from './generate.ts';

/** Every file under a directory, as sorted relative paths with their bytes; paths use `/` on every platform (review finding 4). */
export async function tree(root: string): Promise<Map<string, Buffer>> {
  const paths = (await readdir(root, { recursive: true, withFileTypes: true })).filter((entry) => entry.isFile());
  const files = paths.map((entry) => relative(root, join(entry.parentPath, entry.name)).split(sep).join('/')).sort();
  // One file at a time: reading all 1,276 at once runs out of file descriptors under a limit of 1,024 (PR B review, important 3).
  const read = new Map<string, Buffer>();
  for (const file of files) read.set(file, await readFile(join(root, ...file.split('/'))));
  return read;
}

// One prefix per test file, so a file's cleanup check sees only its own directories.
export const PREFIX = join(tmpdir(), `generated-${randomUUID()}-`);

export async function generated(seed: number): Promise<Map<string, Buffer>> {
  const out = await mkdtemp(PREFIX);
  try {
    await generate(seed, out);
    return await tree(out);
  } finally {
    await rm(out, { recursive: true, force: true });
  }
}
