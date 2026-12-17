import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { expect, test } from 'vitest';

// Invariant 8, spec 005 check 5 and spec 007 check 7: nothing the agent, the engine or the screen runs can reach the
// ground truth or the harness that writes it. ESLint sees imports; this sees a path read as a string.
test.each(['src', 'web'])('no file under %s/ names data/expected or evals/', async (root) => {
  const files = (await readdir(root, { recursive: true })).filter((file) => /\.tsx?$/.test(file));
  for (const file of files) {
    const text = await readFile(join(root, file), 'utf8');
    expect(text, file).not.toContain('data/expected');
    expect(text, file).not.toContain('evals/');
  }
});
