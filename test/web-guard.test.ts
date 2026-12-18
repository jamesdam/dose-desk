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

/** The rules ESLint reports on the operations view holding this code. */
async function reportedOnOps(code: string) {
  const [result] = await new ESLint().lintText(code, { filePath: 'web/ops.tsx' });
  return result!.messages.map((message) => message.ruleId);
}

// Spec 009 check 6's backstop: the operations view counts nothing; every count comes with the payload.
test.each([
  ['export const probe = (cases: string[]) => cases.length;\n', 'no-restricted-properties'],
  ['export const probe = (cases: number[]) => cases.reduce((sum, one) => sum + one, 0);\n', 'no-restricted-syntax'],
  ['export const probe = (cases: string[]) => cases.filter(Boolean);\n', 'no-restricted-syntax'],
])('the operations view may not hold %j', async (code, rule) => {
  expect(await reportedOnOps(code)).toContain(rule);
});
