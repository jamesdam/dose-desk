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
  expect(sentenceWith(readme(), 'Variant 1 is')).toContain('rules on a structured record built from the ground truth');
});

/** A cell of the results table's full-system column, by its measure. */
const fullSystem = (results: string, measure: string) => results.match(new RegExp(`^\\| ${measure} \\| [^|]+ \\| [^|]+ \\| ([^|]+) \\|`, 'm'))![1]!.trim();

// Spec 012 check 7: the README quotes the full-system row by tier and price, with its escalations, and says what it
// does not show.
test("the README quotes the full-system row's name and figures as evals/results.md states them", () => {
  const results = readFileSync('evals/results.md', 'utf8');
  const name = results.match(/\| (Full system \(variant 3\), [^|]+) \|/)![1]!;
  const notes = results.split('## The full-system row')[1]!;
  const assessed = notes.match(/It assessed (\d+ of \d+ cases and escalated \d+ whole)/)![1]!;
  expect(readme()).toContain(name);
  expect(readme()).toContain(assessed);
  expect(readme()).toContain(`${fullSystem(results, 'Critical errors: cases \\(violations\\)').split(' ')[0]} critical errors`);
  expect(readme()).toContain(`${fullSystem(results, 'Model calls')} model calls`);
  expect(readme()).toContain(fullSystem(results, 'Cost').split(' ')[0]!);
  expect(sentenceWith(readme(), 'Variant 2')).toContain('was not run');
  expect(readme()).toContain('an assessed case can still need review');
  expect(readme()).toContain('The ten cases used to choose the tier are among the 300.');
  // PR B review finding 2: the unreadable-answer counts come from the results too, so a rule change can't leave them stale.
  const [, codeAssessed, unreadable, beside, spent] = notes.match(
    /assessed (\d+) cases that the model escalated `answer_unreadable`\. Of the model's (\d+) `answer_unreadable` cases, (\d+) called `requestClarification`.*?, and (\d+) spent/,
  )!;
  expect(readme()).toContain(
    `assessed ${codeAssessed} cases that the model escalated as unreadable answers: in ${beside} of the model's ${unreadable} such cases it called \`requestClarification\``,
  );
  expect(spent).toBe('0'); // the README names no case that spent its budget
  expect(readme()).not.toContain('no model recordings');
});
