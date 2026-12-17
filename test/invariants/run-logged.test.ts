import { mkdtemp, readdir, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { generateText } from 'ai';
import { describe, expect, test } from 'vitest';
import { runLog } from '../../src/agent/log.ts';
import { IdentityLeak, leaks } from '../../src/agent/mask.ts';
import { modelFor, settingsFrom } from '../../src/agent/model.ts';
import type { Identity } from '../../src/types.ts';
import { FRAGMENTS, IDENTITY, placements } from '../planted.ts';
const PROMPT = 'S1-L1\tName: Leo Marchetti  ID: T0000001A\nS1-L3\tMMR Priorix 11 Feb 2025';
const ENDPOINT = { DOSE_DESK_BASE_URL: 'http://endpoint.invalid/v1', DOSE_DESK_API_KEY: 'test-key', DOSE_DESK_MODEL: 'stub' };

const completion = {
  id: 'stub-1',
  object: 'chat.completion',
  created: 0,
  model: 'stub',
  choices: [{ index: 0, message: { role: 'assistant', content: '{"entries": []}' }, finish_reason: 'stop' }],
  usage: { prompt_tokens: 3, completion_tokens: 2, total_tokens: 5 },
};
const stubFetch = async () => new Response(JSON.stringify(completion), { headers: { 'content-type': 'application/json' } });

async function logLines(runs: string) {
  const files = await readdir(runs);
  expect(files).toHaveLength(1);
  const text = await readFile(join(runs, files[0]!), 'utf8');
  return text
    .trimEnd()
    .split('\n')
    .map((line) => JSON.parse(line) as Record<string, unknown>);
}

// Spec 005 check 4 (invariant 11): one file per run; each call's line holds the masked request, mode, hash, model id,
// latency and token use; a blocked request is never written, and the whole file holds no identity value.
test('a run logs each call masked, a blocked request by its reason only, and a missing recording by its hash', async () => {
  const runs = await mkdtemp(join(tmpdir(), 'runs-'));
  const recordings = await mkdtemp(join(tmpdir(), 'recordings-'));
  const log = runLog(runs, 'hard-01');
  const recorder = modelFor(settingsFrom({ ...ENDPOINT, DOSE_DESK_MODE: 'record' }), { recordings, identity: IDENTITY, log, fetch: stubFetch });
  await generateText({ model: recorder, prompt: PROMPT });

  const replayer = modelFor(settingsFrom({ DOSE_DESK_MODEL: 'stub' }), { recordings, identity: IDENTITY, log });
  await expect(generateText({ model: replayer, prompt: 'Marchetti, Leo' })).rejects.toThrow(IdentityLeak);
  await expect(generateText({ model: replayer, prompt: 'nothing recorded' })).rejects.toThrow(/No recording/);

  const lines = await logLines(runs);
  expect(leaks(lines, IDENTITY)).toBe(false);
  expect(lines.map((line) => line.event)).toEqual(['model_call', 'blocked', 'missing_recording']);
  const [call, blocked, missing] = lines;
  expect(call).toMatchObject({ mode: 'record', model: 'stub', hash: expect.stringMatching(/^[0-9a-f]{64}$/), usage: expect.anything() });
  expect(call!.latencyMs).toBeTypeOf('number');
  expect(JSON.stringify(call!.request)).toContain('[REDACTED]');
  expect(blocked).toEqual({ event: 'blocked', reason: 'identity_leak' });
  expect(missing).toEqual({ event: 'missing_recording', mode: 'replay', model: 'stub', hash: expect.stringMatching(/^[0-9a-f]{64}$/) });
});

// Spec 005 check 4: the same scan over every committed recording, against its own case's identity.
test('no committed recording holds its case identity', async () => {
  for (const caseId of await readdir('data/cases')) {
    const identity = JSON.parse(await readFile(join('data/cases', caseId, 'identity.json'), 'utf8')) as Identity;
    const dir = join('data/cases', caseId, 'recordings');
    for (const file of await readdir(dir)) {
      const recording: unknown = JSON.parse(await readFile(join(dir, file), 'utf8'));
      expect(leaks(recording, identity), `${caseId}/${file}`).toBe(false);
    }
  }
});

// Review finding 1: a blocked fragment never reaches the endpoint, and the run's only line is the block's reason.
describe.each(FRAGMENTS)('the fragment %j', (planted) => {
  test.each(Object.entries(placements(planted)))('in a %s message leaves a reason-only log and no request', async (_kind, request) => {
    const runs = await mkdtemp(join(tmpdir(), 'runs-'));
    const bodies: unknown[] = [];
    const fetch = async (_url: unknown, init?: RequestInit) => {
      bodies.push(init?.body);
      return stubFetch();
    };
    const settings = settingsFrom({ ...ENDPOINT, DOSE_DESK_MODE: 'record' });
    const model = modelFor(settings, { recordings: await mkdtemp(join(tmpdir(), 'recordings-')), identity: IDENTITY, log: runLog(runs, 'hard-01'), fetch });
    await expect(generateText({ model, ...request })).rejects.toThrow(IdentityLeak);
    expect(bodies).toEqual([]);
    expect(await logLines(runs)).toEqual([{ event: 'blocked', reason: 'identity_leak' }]);
  });
});
