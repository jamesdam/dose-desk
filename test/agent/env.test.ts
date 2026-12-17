import { spawnSync } from 'node:child_process';
import { mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { expect, test } from 'vitest';
import { assessCase } from '../cli.ts';

// Spec 005 check 3: no test may reach a network, whatever the code under test does. Spec 006 lets a test reach a
// server it started on the loopback address only, so any other host, local names included, still throws.
test.each(['http://endpoint.invalid/v1', 'http://192.0.2.1', 'http://localhost:9'])('fetch to %s throws in every test process', async (url) => {
  await expect(fetch(url)).rejects.toThrow('Tests never use the network');
});

// Spec 005 check 3: only the cli script loads .env, so a .env selecting live mode with a key in the working directory
// leaves a spawned run on replay, byte for byte.
test('a .env in the working directory does not reach a spawned run', async () => {
  const cwd = await mkdtemp(join(tmpdir(), 'env-'));
  await writeFile(join(cwd, '.env'), 'DOSE_DESK_MODE=live\nDOSE_DESK_API_KEY=test-key\nDOSE_DESK_BASE_URL=http://endpoint.invalid/v1\n');
  const run = spawnSync(process.execPath, [resolve('src/cli.ts'), 'assess', 'hard-01', '--cases', resolve('data/cases')], { cwd, encoding: 'utf8', env: {} });
  expect(run.stderr).toBe('');
  expect(run.stdout).toBe(assessCase('hard-01').stdout);
});
