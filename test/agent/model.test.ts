import { mkdtemp, readdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { generateText } from 'ai';
import { expect, test } from 'vitest';
import { leaks } from '../../src/agent/mask.ts';
import { modelFor, settingsFrom } from '../../src/agent/model.ts';
import { endpoint, ENDPOINT_ENV, IDENTITY } from '../planted.ts';

const PROMPT = 'S1-L1\tName: Leo Marchetti  ID: T0000001A\nS1-L3\tMMR Priorix 11 Feb 2025';
const recordings = () => mkdtemp(join(tmpdir(), 'recordings-'));

// Spec 005 check 2: replay is the default, and with no .env the model id is the one the committed recordings use.
test('settings default to replay with the hand-authored model id, and reject an unknown mode', () => {
  expect(settingsFrom({})).toEqual({ mode: 'replay', model: 'hand-authored' });
  expect(() => settingsFrom({ DOSE_DESK_MODE: 'stream' })).toThrow(/DOSE_DESK_MODE/);
});

test('a missing recording is an error naming its hash, never a call', async () => {
  const model = modelFor(settingsFrom({}), { recordings: await recordings(), identity: IDENTITY, log: () => {} });
  await expect(generateText({ model, prompt: PROMPT })).rejects.toThrow(/^No recording for request [0-9a-f]{64}$/);
});

// Settings are read before any model exists, so a missing key stops the run before an adapter could be built.
test.each(['record', 'live'])('%s mode without a key fails before any model is built', (mode) => {
  expect(() => settingsFrom({ DOSE_DESK_MODE: mode, DOSE_DESK_BASE_URL: 'http://endpoint.invalid/v1' })).toThrow(/DOSE_DESK_API_KEY/);
});

// Spec 005 check 2: the only test that sees the bytes on the wire. Record writes the reply under the masked request's
// hash, replay reads it back with no transport, and the body the endpoint received holds no identity value.
test('record writes a recording that replay reads back, and the wire body is masked', async () => {
  const dir = await recordings();
  const { bodies, fetch } = endpoint();
  const recorded = await generateText({
    model: modelFor(settingsFrom({ ...ENDPOINT_ENV, DOSE_DESK_MODE: 'record' }), { recordings: dir, identity: IDENTITY, log: () => {}, fetch }),
    prompt: PROMPT,
  });
  expect(bodies).toHaveLength(1);
  expect(leaks(JSON.parse(bodies[0]!), IDENTITY)).toBe(false);
  expect(await readdir(dir)).toHaveLength(1);

  const replayed = await generateText({
    model: modelFor(settingsFrom({ DOSE_DESK_MODEL: 'stub' }), { recordings: dir, identity: IDENTITY, log: () => {} }),
    prompt: PROMPT,
  });
  expect(replayed.text).toBe(recorded.text);
  expect(bodies).toHaveLength(1);
});
