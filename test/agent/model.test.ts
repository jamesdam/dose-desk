import { spawnSync } from 'node:child_process';
import { cp, mkdtemp, readdir, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { generateText, tool } from 'ai';
import { z } from 'zod';
import { expect, test } from 'vitest';
import { leaks } from '../../src/agent/mask.ts';
import { modelFor, settingsFrom } from '../../src/agent/model.ts';
import { runCase } from '../../src/run.ts';
import { assessCase } from '../cli.ts';
import { endpoint, ENDPOINT_ENV, ENDPOINT_MODEL, IDENTITY } from '../planted.ts';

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
  expect(() => settingsFrom({ ...ENDPOINT_ENV, DOSE_DESK_MODE: mode, DOSE_DESK_API_KEY: undefined })).toThrow(/DOSE_DESK_API_KEY/);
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
    model: modelFor(settingsFrom({ DOSE_DESK_MODEL: 'small' }), { recordings: dir, identity: IDENTITY, log: () => {} }),
    prompt: PROMPT,
  });
  expect(replayed.text).toBe(recorded.text);
  expect(bodies).toHaveLength(1);
});

// Spec 012 check 1: the label is one of a closed set, checked before anything is read or sent; the endpoint's own id is
// sent to the endpoint and nowhere else.
test.each(['stub', '../small', 'small/x', 'SMALL', ''])('the label %j is refused in every mode', (label) => {
  for (const mode of ['replay', 'record', 'live']) {
    expect(() => settingsFrom({ ...ENDPOINT_ENV, DOSE_DESK_MODE: mode, DOSE_DESK_MODEL: label })).toThrow(/DOSE_DESK_MODEL/);
  }
});

test.each(['small', 'mid', 'large'])('replay with the label %s needs no key, URL or endpoint id', (label) => {
  expect(settingsFrom({ DOSE_DESK_MODEL: label })).toEqual({ mode: 'replay', model: label });
});

test.each(['record', 'live'])('%s mode with the hand-authored label fails: it is for replay only', (mode) => {
  expect(() => settingsFrom({ ...ENDPOINT_ENV, DOSE_DESK_MODE: mode, DOSE_DESK_MODEL: 'hand-authored' })).toThrow(/hand-authored/);
});

test.each(['record', 'live'])('%s mode without an endpoint id fails before any model is built', (mode) => {
  expect(() => settingsFrom({ ...ENDPOINT_ENV, DOSE_DESK_MODE: mode, DOSE_DESK_ENDPOINT_MODEL: undefined })).toThrow(/DOSE_DESK_ENDPOINT_MODEL/);
});

test('the endpoint receives its own id; the recording and the log hold only the label', async () => {
  const dir = await recordings();
  const { bodies, fetch } = endpoint();
  const logged: object[] = [];
  const settings = settingsFrom({ ...ENDPOINT_ENV, DOSE_DESK_MODE: 'record' });
  await generateText({ model: modelFor(settings, { recordings: dir, identity: IDENTITY, log: (line) => logged.push(line), fetch }), prompt: PROMPT });
  expect(JSON.parse(bodies[0]!).model).toBe(ENDPOINT_MODEL);
  const [file] = await readdir(dir);
  expect(await readFile(join(dir, file!), 'utf8')).not.toContain(ENDPOINT_MODEL);
  expect(JSON.stringify(logged)).not.toContain(ENDPOINT_MODEL);
  expect(logged).toContainEqual(expect.objectContaining({ event: 'model_call', model: 'small' }));
});

// Spec 012 check 2 (pilot failure 4): record mode creates a case's recordings folder, and refuses one that already holds
// recordings, so a case's recordings always come from one run.
test('record mode creates a missing recordings folder and writes there', async () => {
  const dir = join(await recordings(), 'small', 'gen-001');
  const settings = settingsFrom({ ...ENDPOINT_ENV, DOSE_DESK_MODE: 'record' });
  await generateText({ model: modelFor(settings, { recordings: dir, identity: IDENTITY, log: () => {}, fetch: endpoint().fetch }), prompt: PROMPT });
  expect(await readdir(dir)).toHaveLength(1);
});

test('record mode refuses a recordings folder that already holds a recording, before any call', async () => {
  const dir = await recordings();
  const settings = settingsFrom({ ...ENDPOINT_ENV, DOSE_DESK_MODE: 'record' });
  await generateText({ model: modelFor(settings, { recordings: dir, identity: IDENTITY, log: () => {}, fetch: endpoint().fetch }), prompt: PROMPT });
  const { bodies, fetch } = endpoint();
  expect(() => modelFor(settings, { recordings: dir, identity: IDENTITY, log: () => {}, fetch })).toThrow(/already holds recordings/);
  expect(bodies).toHaveLength(0);
});

test("a case's recordings are where the agent's recordingsOf says", async () => {
  const runs = await mkdtemp(join(tmpdir(), 'runs-'));
  const inputs = { answers: [], travel: [], approvals: [] };
  const settings = settingsFrom({});
  const elsewhere = await recordings();
  await expect(runCase('data/cases/hard-01', inputs, { settings, runs, recordingsOf: () => elsewhere })).rejects.toThrow(/No recording/);
  await cp('data/cases/hard-01/recordings', elsewhere, { recursive: true });
  expect((await runCase('data/cases/hard-01', inputs, { settings, runs, recordingsOf: () => elsewhere })).kind).toBe('assessed');
});

test('the CLI reads recordings from <root>/<label>/<case> when given --recordings', async () => {
  const root = await recordings();
  await cp('data/cases/hard-01/recordings', join(root, 'hand-authored', 'hard-01'), { recursive: true });
  const empty = await mkdtemp(join(tmpdir(), 'cases-'));
  await cp('data/cases/hard-01', join(empty, 'hard-01'), { recursive: true, filter: (path) => !path.includes('recordings') });
  expect(assessCase('hard-01', empty).status).not.toBe(0);
  expect(assessCase('hard-01', empty, ['--recordings', root]).status).toBe(0);
});

// PR A1 review finding 1: the label is checked before the CLI reads any file, the approvals included.
test('the CLI refuses an unknown label before it reads the approvals file', async () => {
  const absent = join(await mkdtemp(join(tmpdir(), 'approvals-')), 'absent.json');
  const args = ['src/cli.ts', 'assess', 'hard-01', '--approvals', absent];
  const run = spawnSync(process.execPath, args, { encoding: 'utf8', env: { DOSE_DESK_MODEL: 'unknown' } });
  expect(run.status).not.toBe(0);
  expect(run.stderr).toMatch(/DOSE_DESK_MODEL must be one of/);
});

// PR A1 review finding 3: endpoints name the model in their errors, so an error holding the endpoint id is withheld.
test('an endpoint error naming the endpoint id surfaces without it', async () => {
  const rejection = { error: { message: `The model \`${ENDPOINT_MODEL}\` does not exist`, type: 'invalid_request_error' } };
  const settings = settingsFrom({ ...ENDPOINT_ENV, DOSE_DESK_MODE: 'live' });
  const model = modelFor(settings, { recordings: await recordings(), identity: IDENTITY, log: () => {}, fetch: endpoint(rejection, 404).fetch });
  const error: unknown = await generateText({ model, prompt: 'hello', maxRetries: 0 }).catch((caught: unknown) => caught);
  expect((error as Error).message).toMatch(/withheld/);
  expect((error as Error).message).not.toContain(ENDPOINT_MODEL);
});

// Spec 012 check 4 (ADR 0008): a tool's description is part of the request, so a wording change alone misses replay.
test('a request whose only change is a tool description has its own hash', async () => {
  const folder = await recordings();
  const settings = settingsFrom({ ...ENDPOINT_ENV, DOSE_DESK_MODE: 'record' });
  const withTool = (description: string) => ({ prompt: 'hello', tools: { lookUp: tool({ description, inputSchema: z.object({}) }) } });
  await generateText({
    model: modelFor(settings, { recordings: folder, identity: IDENTITY, log: () => {}, fetch: endpoint().fetch }),
    ...withTool('Old wording.'),
  });
  const replayer = modelFor(settingsFrom({ DOSE_DESK_MODEL: 'small' }), { recordings: folder, identity: IDENTITY, log: () => {} });
  await expect(generateText({ model: replayer, ...withTool('Old wording.') })).resolves.toBeDefined();
  await expect(generateText({ model: replayer, ...withTool('New wording.') })).rejects.toThrow(/No recording/);
});
