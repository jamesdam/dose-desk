import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { ModelRequest } from '../types.ts';

/** Replay-only model client (ADR 0008): a missing recording is an error, never a live call. */
export async function replay(request: ModelRequest, recordingsDir: string): Promise<unknown> {
  // The request is built in a fixed key order, so JSON.stringify is canonical.
  const hash = createHash('sha256').update(JSON.stringify(request)).digest('hex');
  const recording = await readFile(join(recordingsDir, `${hash}.json`), 'utf8').catch((error: NodeJS.ErrnoException) => {
    if (error.code === 'ENOENT') throw new Error(`No recording for request ${hash}`);
    throw error;
  });
  return JSON.parse(recording);
}
