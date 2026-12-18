import { defineConfig } from 'vitest/config';

// envDir: false keeps .env out of the test process; only the cli script loads it (spec 005 check 3).
export default defineConfig({
  envDir: false,
  test: {
    include: ['test/**/*.test.ts', 'evals/**/*.test.ts', 'web/**/*.test.tsx'],
    setupFiles: ['test/setup.ts'],
  },
});
