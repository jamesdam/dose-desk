import { mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { replay } from '../../src/agent/replay.ts';
import type { ModelRequest } from '../../src/types.ts';

const request: ModelRequest = { model: 'hand-authored', system: 'Point at dose entries.', tools: [], messages: [{ role: 'user', content: 'L1\tMMR' }] };

test('a request with no recording fails, naming its hash; once recorded, it replays', async () => {
  const recordings = await mkdtemp(join(tmpdir(), 'recordings-'));

  const miss = await replay(request, recordings).catch((error: Error) => error.message);
  const hash = String(miss).match(/No recording for request ([0-9a-f]{64})/)?.[1];
  expect(hash).toBeDefined();

  await writeFile(join(recordings, `${hash}.json`), '{"entries":[]}');
  expect(await replay(request, recordings)).toEqual({ entries: [] });
});
