import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { expect, test } from 'vitest';

/** A file names ground truth or the harness that writes it, in one string or in path segments such as `join('data', 'expected')`. */
function namesGroundTruth(text: string): boolean {
  const joined = text.replace(/['"`]\s*,\s*['"`]/g, '/');
  return /data\/expected|evals\//.test(joined);
}

// The guards' own probes name what they forbid; joined natively, as readdir lists them.
const FIXTURES = ['evals-guard.test.ts', 'web-guard.test.ts', join('invariants', 'no-ground-truth-access.test.ts')];

// Invariant 8, spec 005 check 5 and spec 007 check 7: nothing the agent, the engine or the screen runs can reach the
// ground truth or the harness that writes it. ESLint sees imports; this sees a path read as a string.
test.each(['src', 'web', 'test'])('no file under %s/ names data/expected or evals/', async (root) => {
  const files = (await readdir(root, { recursive: true })).filter((file) => /\.tsx?$/.test(file) && !(root === 'test' && FIXTURES.includes(file)));
  for (const file of files) expect(namesGroundTruth(await readFile(join(root, file), 'utf8')), file).toBe(false);
});

// PR A1 review, finding 2: the scan is blind to neither a path built from segments nor a dynamic import.
test.each([
  "await readFile(join('data', 'expected', 'generated', 'gen-001.json'));",
  "const { stream } = await import('../evals/random.ts');",
  "await readFile(resolve(root, 'evals', 'random.ts'));",
])('the scan finds %j', (probe) => {
  expect(namesGroundTruth(probe)).toBe(true);
});
