import { spawnSync } from 'node:child_process';
import { mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { expect, test } from 'vitest';
import { assessCase } from '../cli.ts';

// Spec 005 check 3: no test may reach a network, whatever the code under test does.
test('fetch throws in every test process', async () => {
  await expect(fetch('http://127.0.0.1:9')).rejects.toThrow('Tests never use the network');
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
