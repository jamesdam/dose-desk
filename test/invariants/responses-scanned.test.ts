import { mkdtemp, readdir, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { inspect } from 'node:util';
import { generateText } from 'ai';
import { expect, test } from 'vitest';
import { runLog } from '../../src/agent/log.ts';
import { IdentityLeak, leaks } from '../../src/agent/mask.ts';
import { modelFor, settingsFrom } from '../../src/agent/model.ts';
import { COMPLETION, endpoint, ENDPOINT_ENV, IDENTITY } from '../planted.ts';

const PROMPT = 'S1-L3\tMMR Priorix 11 Feb 2025';

async function run(mode: 'record' | 'replay', fetch?: typeof globalThis.fetch, recordings?: string) {
  const runs = await mkdtemp(join(tmpdir(), 'runs-'));
  const dir = recordings ?? (await mkdtemp(join(tmpdir(), 'recordings-')));
  const settings = settingsFrom({ ...ENDPOINT_ENV, DOSE_DESK_MODE: mode });
  const model = modelFor(settings, { recordings: dir, identity: IDENTITY, log: runLog(runs, 'hard-01'), fetch });
  const outcome = await generateText({ model, prompt: PROMPT }).then(
    (result) => ({ result, error: undefined }),
    (error: unknown) => ({ result: undefined, error }),
  );
  return { ...outcome, recordings: dir, runs };
}

/** Every file a run wrote, parsed, so the scan sees decoded values. */
async function written(dir: string) {
  const files = await readdir(dir);
  const texts = await Promise.all(files.map((file) => readFile(join(dir, file), 'utf8')));
  return texts.flatMap((text) => (dir.includes('runs-') ? text.trimEnd().split('\n') : [text]).filter(Boolean).map((json) => JSON.parse(json) as unknown));
}

// Review finding 2: a response value outside the token counts never reaches a recording, the log or the caller.
test('a planted usage field is dropped: only the numeric token counts are saved and logged', async () => {
  const reply = { ...COMPLETION, usage: { ...COMPLETION.usage, prompt_tokens_details: { patient: IDENTITY.name } } };
  const { result, recordings, runs } = await run('record', endpoint(reply).fetch);
  expect(result?.text).toBe('{"entries": []}');
  expect(leaks(await written(recordings), IDENTITY)).toBe(false);
  expect(leaks(await written(runs), IDENTITY)).toBe(false);
  expect((await written(recordings))[0]).toMatchObject({ usage: { inputTokens: { total: 3 }, outputTokens: { total: 2 } } });
});

test('a planted response text is neither saved nor returned, and the error names no value', async () => {
  const reply = { ...COMPLETION, choices: [{ ...COMPLETION.choices[0], message: { role: 'assistant', content: `Patient ${IDENTITY.id}` } }] };
  const { error, recordings, runs } = await run('record', endpoint(reply).fetch);
  expect(error).toBeInstanceOf(IdentityLeak);
  expect(leaks(inspect(error, { depth: 10 }), IDENTITY)).toBe(false);
  expect(await readdir(recordings)).toEqual([]);
  expect(leaks(await written(runs), IDENTITY)).toBe(false);
});

test('a recording holding an identity value is not replayed, and the error names no value', async () => {
  const { recordings } = await run('record', endpoint().fetch);
  const [file] = await readdir(recordings);
  const path = join(recordings, file!);
  await writeFile(path, (await readFile(path, 'utf8')).replace('{\\"entries\\": []}', 'LeoM'));
  const { error, runs } = await run('replay', undefined, recordings);
  expect(error).toBeInstanceOf(IdentityLeak);
  expect(leaks(inspect(error, { depth: 10 }), IDENTITY)).toBe(false);
  expect(leaks(await written(runs), IDENTITY)).toBe(false);
});

test('an endpoint rejection echoing an identity value surfaces without it', async () => {
  const rejection = { error: { message: `Unknown patient ${IDENTITY.name} ${IDENTITY.id}`, type: 'invalid_request_error' } };
  const { error, runs } = await run('record', endpoint(rejection, 400).fetch);
  expect((error as Error).message).toMatch(/withheld/);
  expect(leaks(inspect(error, { depth: 10 }), IDENTITY)).toBe(false);
  expect(leaks(await written(runs), IDENTITY)).toBe(false);
});
