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
