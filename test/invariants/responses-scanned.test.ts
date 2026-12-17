import { mkdtemp, readdir, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { inspect } from 'node:util';
import { generateText } from 'ai';
import { describe, expect, test } from 'vitest';
import { runLog } from '../../src/agent/log.ts';
import { IdentityLeak, leaks } from '../../src/agent/mask.ts';
import { modelFor, settingsFrom } from '../../src/agent/model.ts';
import { COMPLETION, endpoint, ENDPOINT_ENV, IDENTITY } from '../planted.ts';

const PROMPT = 'S1-L3\tMMR Priorix 11 Feb 2025';

async function run(mode: 'record' | 'replay', fetch?: typeof globalThis.fetch, recordings?: string) {
  const runs = await mkdtemp(join(tmpdir(), 'runs-'));
  const dir = recordings ?? (await mkdtemp(join(tmpdir(), 'recordings-')));
  const settings = settingsFrom({ ...ENDPOINT_ENV, DOSE_DESK_MODE: mode });
  const model = modelFor(settings, { recordings: dir, identity: IDENTITY, log: runLog(runs, 'hard-01', IDENTITY), fetch });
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

// Re-review finding 1: the final JSON is text inside the response, so a name escaped inside it (a Unicode escape or an
// embedded newline in each token) must be found after decoding, in plain text and in a tool call's arguments alike.
const ESCAPED = {
  'Unicode-escaped letters': { text: '{"narrative": "L\\u0065o March\\u0065tti"}' },
  'newline escapes inside each token': { text: '{"narrative": "Le\\no Marc\\nhetti"}' },
  'a tool call argument': { input: '{"note": "L\\u0065o"}' },
};

const repliedWith = ({ text, input }: { text?: string; input?: string }) => {
  const message = input
    ? { role: 'assistant', content: null, tool_calls: [{ id: 'c1', type: 'function', function: { name: 'readLine', arguments: input } }] }
    : { role: 'assistant', content: text };
  return { ...COMPLETION, choices: [{ index: 0, message, finish_reason: input ? 'tool_calls' : 'stop' }] };
};
const recordedAs = ({ text, input }: { text?: string; input?: string }) =>
  input ? [{ type: 'tool-call', toolCallId: 'c1', toolName: 'readLine', input }] : [{ type: 'text', text }];

describe.each(Object.entries(ESCAPED))('a response holding a name as %s', (_kind, planted) => {
  test('is not saved or returned in record mode', async () => {
    const { error, recordings, runs } = await run('record', endpoint(repliedWith(planted)).fetch);
    expect(error).toBeInstanceOf(IdentityLeak);
    expect(await readdir(recordings)).toEqual([]);
    expect(leaks(await written(runs), IDENTITY)).toBe(false);
  });

  test('is not returned in replay mode', async () => {
    const { recordings } = await run('record', endpoint().fetch);
    const [file] = await readdir(recordings);
    const path = join(recordings, file!);
    const recording = JSON.parse(await readFile(path, 'utf8')) as Record<string, unknown>;
    await writeFile(path, JSON.stringify({ ...recording, content: recordedAs(planted) }));
    const { error, runs } = await run('replay', undefined, recordings);
    expect(error).toBeInstanceOf(IdentityLeak);
    expect(leaks(await written(runs), IDENTITY)).toBe(false);
  });
});

// Re-review 2: each part can pass alone while the text the caller joins holds the name, so the joined text of all parts,
// in order, is scanned too, and decoded where it is JSON.
type Part = { type: 'text' | 'reasoning'; text: string } | { type: 'tool-call'; toolCallId: string; toolName: string; input: string };
const textPart = (text: string): Part => ({ type: 'text', text });
const SPLIT: Record<string, Part[]> = {
  'escaped final JSON across two text parts': [textPart('{"narrative": "Le'), textPart('o March\\u0065tti"}')],
  'plain name across three text parts': [textPart('Le'), textPart('o Marc'), textPart('hetti')],
  'reasoning and the text after it': [{ type: 'reasoning', text: 'Marc' }, textPart('hetti')],
  'text and the tool call after it': [textPart('Marc'), { type: 'tool-call', toolCallId: 'c1', toolName: 'readLine', input: '"hetti"' }],
};

/** The compatible endpoint returns at most one reasoning, one text and the tool calls, in that order. */
function completionOf(parts: Part[]) {
  const texts = parts.flatMap((part) => (part.type === 'text' ? [part.text] : []));
  const reasoning = parts.flatMap((part) => (part.type === 'reasoning' ? [part.text] : []));
  if (texts.length > 1 || reasoning.length > 1) return undefined;
  const calls = parts.flatMap((part) =>
    part.type === 'tool-call' ? [{ id: part.toolCallId, type: 'function', function: { name: part.toolName, arguments: part.input } }] : [],
  );
  const message = { role: 'assistant', content: texts[0] ?? null, reasoning_content: reasoning[0], ...(calls.length ? { tool_calls: calls } : {}) };
  return { ...COMPLETION, choices: [{ index: 0, message, finish_reason: calls.length ? 'tool_calls' : 'stop' }] };
}

async function failureLines(runs: string) {
  return (await written(runs)) as Record<string, unknown>[];
}

// The compatible endpoint can't return several text parts, so record mode is tested on the splits it can return.
const recordable = Object.entries(SPLIT).filter(([, parts]) => completionOf(parts));
test.each(recordable)('a name split as %s is one identity_leak failure in record mode, with nothing saved or returned', async (_kind, parts) => {
  const { result, error, recordings, runs } = await run('record', endpoint(completionOf(parts)).fetch);
  expect(result).toBeUndefined();
  expect(error).toBeInstanceOf(IdentityLeak);
  expect(await readdir(recordings)).toEqual([]);
  expect(await failureLines(runs)).toMatchObject([{ event: 'failed', reason: 'identity_leak' }]);
});

describe.each(Object.entries(SPLIT))('a response with a name split as %s', (_kind, parts) => {
  test('is one identity_leak failure in replay mode, with nothing returned', async () => {
    const { recordings } = await run('record', endpoint().fetch);
    const [file] = await readdir(recordings);
    const path = join(recordings, file!);
    const recording = JSON.parse(await readFile(path, 'utf8')) as Record<string, unknown>;
    await writeFile(path, JSON.stringify({ ...recording, content: parts }));
    const { result, error, runs } = await run('replay', undefined, recordings);
    expect(result).toBeUndefined();
    expect(error).toBeInstanceOf(IdentityLeak);
    expect(await failureLines(runs)).toMatchObject([{ event: 'failed', reason: 'identity_leak' }]);
  });
});

// Re-review 3: what is scanned is what the caller reads. Reasoning, prepended or interleaved, can break every join
// except the caller's own, so the reply is reduced to the joined text and the tool calls, and that is scanned.
const READ_AS_JOINED: Record<string, Part[]> = {
  'reasoning prepended to an escaped final JSON split across text parts': [
    { type: 'reasoning', text: 'x' },
    textPart('{"narrative": "L\\u00'),
    textPart('65o March\\u0065tti"}'),
  ],
  'reasoning interleaved between plain name fragments': [
    textPart('Le'),
    { type: 'reasoning', text: 'x' },
    textPart('o Marc'),
    { type: 'reasoning', text: 'y' },
    textPart('hetti'),
  ],
};

/** Writes the parts given as the content of a fresh recording and returns its directory. */
async function recordingOf(parts: Part[]) {
  const { recordings } = await run('record', endpoint().fetch);
  const [file] = await readdir(recordings);
  const path = join(recordings, file!);
  const recording = JSON.parse(await readFile(path, 'utf8')) as Record<string, unknown>;
  await writeFile(path, JSON.stringify({ ...recording, content: parts }));
  return recordings;
}

test.each(Object.entries(READ_AS_JOINED))('%s is one identity_leak failure in replay mode, with nothing returned', async (_kind, parts) => {
  const { result, error, runs } = await run('replay', undefined, await recordingOf(parts));
  expect(result).toBeUndefined();
  expect(error).toBeInstanceOf(IdentityLeak);
  expect(await failureLines(runs)).toMatchObject([{ event: 'failed', reason: 'identity_leak' }]);
});

test('reasoning is never saved, returned or logged in record mode', async () => {
  const reply = completionOf([{ type: 'reasoning', text: 'private chain' }, textPart('{"entries": []}')]);
  const { result, recordings, runs } = await run('record', endpoint(reply).fetch);
  expect(result?.text).toBe('{"entries": []}');
  expect(result?.reasoningText).toBeUndefined();
  const saved = JSON.stringify(await written(recordings)) + JSON.stringify(await written(runs));
  expect(saved).not.toContain('private chain');
  expect(saved).not.toContain('"type":"reasoning"');
});

test('reasoning in a recording is never returned in replay mode', async () => {
  const recordings = await recordingOf([{ type: 'reasoning', text: 'private chain' }, textPart('{"entries": '), textPart('[]}')]);
  const { result } = await run('replay', undefined, recordings);
  expect(result?.text).toBe('{"entries": []}');
  expect(result?.reasoningText).toBeUndefined();
  expect(result?.content).toEqual([{ type: 'text', text: '{"entries": []}' }]);
});
