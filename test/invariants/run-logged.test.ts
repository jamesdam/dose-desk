import { mkdtemp, readdir, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { generateText } from 'ai';
import { describe, expect, test } from 'vitest';
import { runLog } from '../../src/agent/log.ts';
import { IdentityLeak, leaks } from '../../src/agent/mask.ts';
import { modelFor, settingsFrom } from '../../src/agent/model.ts';
import type { Identity } from '../../src/types.ts';
import { assessCase, hard01Copy } from '../cli.ts';
import { COMPLETION, endpoint, ENDPOINT_ENV, FRAGMENTS, IDENTITY, placements } from '../planted.ts';

const PROMPT = 'S1-L1\tName: Leo Marchetti  ID: T0000001A\nS1-L3\tMMR Priorix 11 Feb 2025';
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
  const recorder = modelFor(settingsFrom({ ...ENDPOINT_ENV, DOSE_DESK_MODE: 'record' }), { recordings, identity: IDENTITY, log, fetch: endpoint().fetch });
  await generateText({ model: recorder, prompt: PROMPT });

  const replayer = modelFor(settingsFrom({ DOSE_DESK_MODEL: 'stub' }), { recordings, identity: IDENTITY, log });
  await expect(generateText({ model: replayer, prompt: 'Marchetti, Leo' })).rejects.toThrow(IdentityLeak);
  await expect(generateText({ model: replayer, prompt: 'nothing recorded' })).rejects.toThrow(/No recording/);

  const lines = await logLines(runs);
  expect(leaks(lines, IDENTITY)).toBe(false);
  expect(lines.map((line) => line.event)).toEqual(['model_call', 'blocked', 'failed']);
  const [call, blocked, missing] = lines;
  expect(call).toMatchObject({ mode: 'record', model: 'stub', hash: expect.stringMatching(/^[0-9a-f]{64}$/), usage: expect.anything() });
  expect(call!.latencyMs).toBeTypeOf('number');
  expect(JSON.stringify(call!.request)).toContain('[REDACTED]');
  expect(blocked).toEqual({ event: 'blocked', reason: 'identity_leak' });
  expect(missing).toMatchObject({ event: 'failed', reason: 'missing_recording', mode: 'replay' });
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
    const { bodies, fetch } = endpoint();
    const settings = settingsFrom({ ...ENDPOINT_ENV, DOSE_DESK_MODE: 'record' });
    const model = modelFor(settings, { recordings: await mkdtemp(join(tmpdir(), 'recordings-')), identity: IDENTITY, log: runLog(runs, 'hard-01'), fetch });
    await expect(generateText({ model, ...request })).rejects.toThrow(IdentityLeak);
    expect(bodies).toEqual([]);
    expect(await logLines(runs)).toEqual([{ event: 'blocked', reason: 'identity_leak' }]);
  });
});

const recordingsDir = () => mkdtemp(join(tmpdir(), 'recordings-'));

/** A recordings directory holding one recording for PROMPT, rewritten with the text given. */
async function recordedAs(text: string) {
  const recordings = await recordingsDir();
  const settings = settingsFrom({ ...ENDPOINT_ENV, DOSE_DESK_MODE: 'record' });
  await generateText({ model: modelFor(settings, { recordings, identity: IDENTITY, log: () => {}, fetch: endpoint().fetch }), prompt: PROMPT });
  const [file] = await readdir(recordings);
  await writeFile(join(recordings, file!), text);
  return recordings;
}

const rejection = { error: { message: `Unknown patient ${IDENTITY.name}`, type: 'invalid_request_error' } };
const leakyReply = { ...COMPLETION, choices: [{ ...COMPLETION.choices[0], message: { role: 'assistant', content: IDENTITY.id } }] };
const failures = {
  missing_recording: async () => ({ mode: 'replay' as const, recordings: await recordingsDir() }),
  bad_recording: async () => ({ mode: 'replay' as const, recordings: await recordedAs('{ not json') }),
  endpoint_error: async () => ({ mode: 'record' as const, recordings: await recordingsDir(), fetch: endpoint(rejection, 400).fetch }),
  identity_leak: async () => ({ mode: 'record' as const, recordings: await recordingsDir(), fetch: endpoint(leakyReply).fetch }),
  write_failed: async () => ({ mode: 'record' as const, recordings: join(await recordingsDir(), 'absent'), fetch: endpoint().fetch }),
};

// Review finding 3: a failed call still leaves its run a record: exactly one line with mode, hash, elapsed time and
// a fixed reason, never the raw error or the request.
test.each(Object.entries(failures))('a fresh run failing with %s logs exactly one failure line', async (reason, setUp) => {
  const runs = await mkdtemp(join(tmpdir(), 'runs-'));
  const { mode, recordings, fetch } = { fetch: undefined, ...(await setUp()) };
  const model = modelFor(settingsFrom({ ...ENDPOINT_ENV, DOSE_DESK_MODE: mode }), { recordings, identity: IDENTITY, log: runLog(runs, 'hard-01'), fetch });
  await expect(generateText({ model, prompt: PROMPT })).rejects.toThrow();
  expect(await logLines(runs)).toEqual([
    { event: 'failed', reason, mode, model: 'stub', hash: expect.stringMatching(/^[0-9a-f]{64}$/), latencyMs: expect.any(Number) },
  ]);
});

// Re-review finding 2: a recording that parses but has the wrong shape is a bad recording, never a logged success.
test('a recording with null content logs exactly one bad_recording line and a safe error', async () => {
  const valid = { content: [], finishReason: { unified: 'stop' }, usage: { inputTokens: {}, outputTokens: {} }, warnings: [] };
  const recordings = await recordedAs(JSON.stringify({ ...valid, content: null }));
  const runs = await mkdtemp(join(tmpdir(), 'runs-'));
  const model = modelFor(settingsFrom({ ...ENDPOINT_ENV, DOSE_DESK_MODE: 'replay' }), {
    recordings,
    identity: IDENTITY,
    log: runLog(runs, 'hard-01'),
    fetch: undefined,
  });
  await expect(generateText({ model, prompt: PROMPT })).rejects.toThrow(/^Recording [0-9a-f]{64} is not a valid model response$/);
  expect(await logLines(runs)).toEqual([
    { event: 'failed', reason: 'bad_recording', mode: 'replay', model: 'stub', hash: expect.stringMatching(/^[0-9a-f]{64}$/), latencyMs: expect.any(Number) },
  ]);
});

// Spec 005 checks 4 and 8: a CLI run replays through the loop and logs to its own file in the --runs directory.
test('a CLI run writes one log file under --runs, its model call masked', async () => {
  const runs = await mkdtemp(join(tmpdir(), 'runs-'));
  const run = assessCase('hard-01', 'data/cases', ['--runs', runs]);
  expect(run.stderr).toBe('');
  const lines = await logLines(runs);
  expect(lines.map((line) => line.event)).toContain('model_call');
  expect(leaks(lines, IDENTITY)).toBe(false);
});

// Spec 005 check 1: a value masking leaves blocks the call, and the case escalates identity_leak without it.
test('a booklet holding a name variant escalates identity_leak, logged by reason only', async () => {
  const copy = await hard01Copy();
  await copy.editBooklet((text) => `${text}Parent: Marchetti, Leo\n`);
  const runs = await mkdtemp(join(tmpdir(), 'runs-'));
  const run = assessCase('hard-01', copy.casesDir, ['--runs', runs]);
  expect(JSON.parse(run.stdout)).toEqual({ kind: 'escalated', reason: 'identity_leak', lines: [] });
  expect(leaks(run.stdout + run.stderr, IDENTITY)).toBe(false);
  expect(await logLines(runs)).toEqual([{ event: 'blocked', reason: 'identity_leak' }]);
});
