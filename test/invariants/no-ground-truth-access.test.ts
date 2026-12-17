import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { expect, test } from 'vitest';

// Invariant 8, spec 005 check 5: nothing the agent or the engine runs can reach the ground truth.
test('no file under src/ names data/expected', async () => {
  const files = (await readdir('src', { recursive: true })).filter((file) => file.endsWith('.ts'));
  for (const file of files) expect(await readFile(join('src', file), 'utf8'), file).not.toContain('data/expected');
});
