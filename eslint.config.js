import js from '@eslint/js';
import tseslint from 'typescript-eslint';
import prettier from 'eslint-config-prettier';

export default tseslint.config(
  { ignores: ['node_modules/', 'dist/', 'coverage/', 'runs/'] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  prettier,
  {
    ignores: ['evals/**'],
    rules: {
      // Ground truth is for the evaluation harness only (invariant 8).
      'no-restricted-imports': ['error', { patterns: [{ group: ['**/data/expected/**'], message: 'Runtime code must not load ground truth.' }] }],
    },
  },
  {
    // Spec 006 check 4, a backstop to the invariant 2 test: the browser formats what the payload holds and computes no
    // date, status or rule, so it reaches no engine code and no date object outside the formatter.
    files: ['web/**/*.ts', 'web/**/*.tsx'],
    ignores: ['web/**/*.test.tsx'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            { group: ['**/data/expected/**'], message: 'Runtime code must not load ground truth.' },
            { group: ['**/src/**', '!**/src/types.ts'], message: 'The screen renders the payload: it imports types only from src/.' },
          ],
        },
      ],
      'no-restricted-globals': [
        'error',
        { name: 'Date', message: 'Only web/format.ts formats dates; the screen computes none.' },
        { name: 'Temporal', message: 'The screen computes no date.' },
      ],
      // The same globals reached through the global object (review B-F3).
      'no-restricted-properties': [
        'error',
        ...['globalThis', 'window', 'self'].flatMap((object) => [
          { object, property: 'Date', message: 'Only web/format.ts formats dates; the screen computes none.' },
          { object, property: 'Temporal', message: 'The screen computes no date.' },
        ]),
      ],
    },
  },
  {
    files: ['web/format.ts'],
    rules: { 'no-restricted-globals': ['error', { name: 'Temporal', message: 'The screen computes no date.' }] },
  },
  {
    files: ['src/decide/**'],
    rules: {
      // Answers and approvals rerun code only, so decide must not reach the model step (spec 003 check 9).
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            { group: ['**/data/expected/**'], message: 'Runtime code must not load ground truth.' },
            { group: ['**/agent/**'], message: 'src/decide/ reruns code only: it must not import the model step.' },
          ],
        },
      ],
    },
  },
);
