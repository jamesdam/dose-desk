import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';

// Spec 011 check 6: the README quotes the evaluation as evals/results.md states it. Tests under test/ may not name evals/
// (invariant 8), so this one lives with the harness.

const readme = () => readFileSync('README.md', 'utf8');
const sentenceWith = (text: string, part: string) => text.split(/(?<=[.!?])\s+/).find((sentence) => sentence.includes(part)) ?? '';

test("the README quotes the evaluation's different-targets sentence and its figures with their row", () => {
  const targets = readFileSync('evals/results.md', 'utf8').match(/^\*\*(Variant 1 reads .+)\*\*$/m)![1]!;
  expect(readme()).toContain(targets);
  expect(sentenceWith(readme(), '81 of 300')).toContain('code-read assessment, no model');
  expect(sentenceWith(readme(), '60 escalated')).toContain('code-read assessment, no model');
  expect(readme()).toContain('14 templates');
  expect(readme()).toMatch(/[Vv]ariants 2 and 3 were not run/);
});
