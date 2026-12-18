import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';

// Spec 011 check 6: the README quotes the evaluation as evals/results.md states it. Tests under test/ may not name evals/
// (invariant 8), so this one lives with the harness.

const readme = () => readFileSync('README.md', 'utf8');
const sentenceWith = (text: string, part: string) => text.split(/(?<=[.!?])\s+/).find((sentence) => sentence.includes(part)) ?? '';

/** A cell of the results table's code-read column, by its measure. */
const codeRead = (results: string, measure: string) => results.match(new RegExp(`^\\| ${measure} \\| [^|]+ \\| (\\d+) \\|`, 'm'))![1]!;

test("the README quotes the evaluation's different-targets sentence and its figures with their row", () => {
  const results = readFileSync('evals/results.md', 'utf8');
  const targets = results.match(/^\*\*(Variant 1 reads .+)\*\*$/m)![1]!;
  const cases = codeRead(results, 'Cases');
  const settled = codeRead(results, 'Settled, truth settled');
  const escalated = results.split('## Code-read assessment (no model)')[1]!.match(/^### Escalated cases \((\d+)\)$/m)![1]!;
  const templates = results.match(/reuse (\d+) templates/)![1]!;
  expect(readme()).toContain(targets);
  expect(sentenceWith(readme(), `${settled} of ${cases} cases were settled`)).toContain('code-read assessment, no model');
  expect(sentenceWith(readme(), `${escalated} escalated whole`)).toContain('code-read assessment, no model');
  expect(readme()).toContain(`reuse ${templates} templates`);
  expect(readme()).toMatch(/[Vv]ariants 2 and 3[^.]* were not run/);
  // Review finding 3: say plainly that no model was measured, and what variant 1 is.
  expect(sentenceWith(readme(), 'Variants 2 and 3')).toContain('the only rows with a model in them');
  expect(sentenceWith(readme(), 'Variant 1 is')).toContain('rules on a structured record built from the ground truth');
});
