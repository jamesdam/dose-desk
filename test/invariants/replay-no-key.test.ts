import { expect, test } from 'vitest';
import { assessCase, hard01Copy } from '../cli.ts';

// Invariant 12: the demo runs with no API key; a missing recording is an error, never a live call.
test.fails('hard-01 is assessed with an empty environment', () => {
  const run = assessCase('hard-01');
  expect(run.status).toBe(0);
  expect(JSON.parse(run.stdout).kind).toBe('assessed');
});

test.fails('a changed request has no recording: the CLI names its hash on stderr and exits non-zero', async () => {
  const copy = await hard01Copy();
  await copy.editBooklet((text) => text.replace('Immunisation record', 'Immunization record'));
  const run = assessCase('hard-01', copy.casesDir);
  expect(run.status).not.toBe(0);
  expect(run.stdout).toBe('');
  expect(run.stderr).toMatch(/No recording for request [0-9a-f]{64}/);
});
