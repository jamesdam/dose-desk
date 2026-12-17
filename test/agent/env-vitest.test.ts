import { spawnSync } from 'node:child_process';
import { copyFile, mkdir, mkdtemp, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { expect, test } from 'vitest';

const PROBE = `import { expect, test } from 'vitest';
test('the project .env is not visible', () => {
  expect(import.meta.env.VITE_VISIBLE).toBeUndefined();
  expect(process.env.DOSE_DESK_MODE).toBeUndefined();
});
`;

// Review finding 4: the test runner itself must not load .env, where a prefixed variable could expand a live
// setting into the test process. Runs this project's vitest config in a copy that holds such a .env.
test('the vitest config never loads .env into the test process', async () => {
  const root = await mkdtemp(join(tmpdir(), 'vitest-env-'));
  await mkdir(join(root, 'test'));
  await symlink(resolve('node_modules'), join(root, 'node_modules'));
  await copyFile('vitest.config.ts', join(root, 'vitest.config.ts'));
  await copyFile('test/setup.ts', join(root, 'test/setup.ts'));
  await writeFile(join(root, 'test/probe.test.ts'), PROBE);
  await writeFile(join(root, '.env'), 'DOSE_DESK_MODE=live\nVITE_VISIBLE=${DOSE_DESK_MODE}\n');
  const run = spawnSync(process.execPath, [resolve('node_modules/vitest/vitest.mjs'), 'run'], { cwd: root, encoding: 'utf8', env: {} });
  expect(run.stdout + run.stderr).toContain('1 passed');
  expect(run.status).toBe(0);
}, 30_000);
