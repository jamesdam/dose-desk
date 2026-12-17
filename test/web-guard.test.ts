import { ESLint } from 'eslint';
import { expect, test } from 'vitest';

/** The rules ESLint reports on a module of the screen holding this code; nothing is imported or run. */
async function reported(code: string) {
  const [result] = await new ESLint().lintText(code, { filePath: 'web/probe.tsx' });
  return result!.messages.map((message) => message.ruleId);
}

// Spec 006 check 4's backstop, review B-F3: the screen may load no ground truth (invariant 8) and reach no date object,
// whether by name or through the global object.
test.each([
  ["import truth from '../data/expected/hard-01.json';\nexport const probe = truth;\n", 'no-restricted-imports'],
  ["import { RULES } from '../src/knowledge/rules.ts';\nexport const probe = RULES;\n", 'no-restricted-imports'],
  ['export const probe = new Date();\n', 'no-restricted-globals'],
  ['export const probe = globalThis.Date.now();\n', 'no-restricted-properties'],
  ['export const probe = window.Date.now();\n', 'no-restricted-properties'],
  ['export const probe = globalThis.Temporal;\n', 'no-restricted-properties'],
])('the screen may not hold %j', async (code, rule) => {
  expect(await reported(code)).toContain(rule);
});
