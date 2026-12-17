import { ESLint } from 'eslint';
import { expect, test } from 'vitest';

/** The rules ESLint reports on a module at this path holding this code; nothing is imported or run. */
async function reported(filePath: string, code: string) {
  const [result] = await new ESLint().lintText(`${code}\nexport const probe = imported;\n`, { filePath });
  return result!.messages.map((message) => message.ruleId);
}

// Spec 007 check 7 (invariant 8): runtime code reaches neither the harness nor the ground truth it writes.
test.each([
  ['src/probe.ts', "import imported from '../evals/generate.ts';"],
  ['src/probe.ts', "import imported from '../data/expected/generated/gen-001.json';"],
  ['src/decide/probe.ts', "import imported from '../../evals/random.ts';"],
  ['web/probe.tsx', "import imported from '../evals/templates.ts';"],
])('%s may not hold %j', async (filePath, code) => {
  expect(await reported(filePath, code)).toContain('no-restricted-imports');
});

// The generator writes labels without running a rule (decision 1), so it reaches only types and the knowledge tables.
test.each(['evals/generate.ts', 'evals/templates.ts', 'evals/inject.ts', 'evals/random.ts'])(
  'the generator file %s may not import the engine',
  async (filePath) => {
    expect(await reported(filePath, "import imported from '../src/decide/verify.ts';")).toContain('no-restricted-imports');
  },
);

test.each([
  ['evals/templates.ts', "import imported from '../src/knowledge/products.ts';"],
  ['evals/generate.ts', "import type imported from '../src/types.ts';"],
  ['evals/harness.ts', "import imported from '../src/decide/verify.ts';"],
])('%s may hold %j', async (filePath, code) => {
  expect(await reported(filePath, code)).not.toContain('no-restricted-imports');
});

// PR A1 review, finding 2: a dynamic import reaches the harness as surely as a static one, from tests too.
test.each([
  ['src/probe.ts', "const imported = await import('../evals/random.ts');"],
  ['test/probe.test.ts', "const imported = await import('../evals/random.ts');"],
  ['web/probe.tsx', "const imported = await import('../data/expected/generated/gen-001.json');"],
])('%s may not hold the dynamic %j', async (filePath, code) => {
  expect(await reported(filePath, code)).toContain('no-restricted-syntax');
});

// PR A1 review, finding 3: the exception names whole files, so no traversal or dynamic import leaves it.
test.each([
  ['evals/inject.ts', "import imported from '../src/knowledge/../decide/verify.ts';", 'no-restricted-imports'],
  ['evals/generate.ts', "import imported from '../src/types.ts/../decide/verify.ts';", 'no-restricted-imports'],
  ['evals/random.ts', "const imported = await import('../src/decide/verify.ts');", 'no-restricted-syntax'],
  ['evals/templates.ts', "const imported = await import('../src/knowledge/products.ts');", 'no-restricted-syntax'],
])('the generator file %s may not hold %j', async (filePath, code, rule) => {
  expect(await reported(filePath, code)).toContain(rule);
});
