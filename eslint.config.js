import js from '@eslint/js';
import tseslint from 'typescript-eslint';
import prettier from 'eslint-config-prettier';

// Ground truth, and the harness that writes it, are for evals/ only (invariant 8, spec 007 check 7).
const groundTruth = [
  { group: ['**/data/expected/**'], message: 'Runtime code must not load ground truth.' },
  { group: ['**/evals/**'], message: 'Runtime code must not reach the evaluation harness.' },
];

const importOfTruth = {
  selector: 'ImportExpression[source.value=/(^|\\/)(evals|data\\/expected)\\//]',
  message: 'Runtime code must not reach ground truth or the harness.',
};

// The date globals reached through the global object (review B-F3).
const globalDates = ['globalThis', 'window', 'self'].flatMap((object) => [
  { object, property: 'Date', message: 'Only web/format.ts formats dates; the screen computes none.' },
  { object, property: 'Temporal', message: 'The screen computes no date.' },
]);

export default tseslint.config(
  { ignores: ['node_modules/', 'dist/', 'coverage/', 'runs/'] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  prettier,
  {
    ignores: ['evals/**'],
    rules: {
      'no-restricted-imports': ['error', { patterns: groundTruth }],
      // no-restricted-imports doesn't see import(); a path built at run time is left to the invariant 8 scan.
      'no-restricted-syntax': ['error', importOfTruth],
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
          patterns: [...groundTruth, { group: ['**/src/**', '!**/src/types.ts'], message: 'The screen renders the payload: it imports types only from src/.' }],
        },
      ],
      'no-restricted-globals': [
        'error',
        { name: 'Date', message: 'Only web/format.ts formats dates; the screen computes none.' },
        { name: 'Temporal', message: 'The screen computes no date.' },
      ],
      'no-restricted-properties': ['error', ...globalDates],
    },
  },
  {
    // Spec 009 check 6: the operations view counts nothing; every count comes with the payload.
    files: ['web/ops.tsx'],
    rules: {
      'no-restricted-properties': ['error', ...globalDates, { property: 'length', message: 'The payload carries every count: the view counts nothing.' }],
      'no-restricted-syntax': [
        'error',
        importOfTruth,
        { selector: 'CallExpression[callee.property.name=/^(reduce|filter)$/]', message: 'The payload carries every count and list: the view derives none.' },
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
          patterns: [...groundTruth, { group: ['**/agent/**'], message: 'src/decide/ reruns code only: it must not import the model step.' }],
        },
      ],
    },
  },
  {
    // Spec 007 decision 1: the generator copies hand labels and runs no rule, so it reaches only types and the
    // knowledge tables. The rest of evals/, the harness that scores the engine, may import it (F9).
    files: ['evals/generate.ts', 'evals/templates.ts', 'evals/inject.ts', 'evals/random.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              regex: '(^|/)src/(?!(types|knowledge/(products|rules|policies))\\.ts$)',
              message: 'The generator labels by hand: it imports only src/types.ts and src/knowledge/.',
            },
          ],
        },
      ],
      // A run-time import could reach anything; the generator needs none.
      'no-restricted-syntax': ['error', { selector: 'ImportExpression', message: 'The generator imports statically, so the rule above sees every import.' }],
    },
  },
);
