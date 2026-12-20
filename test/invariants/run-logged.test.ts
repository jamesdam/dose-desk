import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { cp, mkdir, mkdtemp, readdir, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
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
  const log = runLog(runs, 'hard-01', IDENTITY);
  const recorder = modelFor(settingsFrom({ ...ENDPOINT_ENV, DOSE_DESK_MODE: 'record' }), { recordings, identity: IDENTITY, log, fetch: endpoint().fetch });
  await generateText({ model: recorder, prompt: PROMPT });

  const replayer = modelFor(settingsFrom({ DOSE_DESK_MODEL: 'small' }), { recordings, identity: IDENTITY, log });
  await expect(generateText({ model: replayer, prompt: 'Marchetti, Leo' })).rejects.toThrow(IdentityLeak);
  await expect(generateText({ model: replayer, prompt: 'nothing recorded' })).rejects.toThrow(/No recording/);

  const lines = await logLines(runs);
  expect(leaks(lines, IDENTITY)).toBe(false);
  expect(lines.map((line) => line.event)).toEqual(['model_call', 'blocked', 'failed']);
  const [call, blocked, missing] = lines;
  expect(call).toMatchObject({ mode: 'record', model: 'small', hash: expect.stringMatching(/^[0-9a-f]{64}$/), usage: expect.anything() });
  expect(call!.latencyMs).toBeTypeOf('number');
  expect(JSON.stringify(call!.request)).toContain('[REDACTED]');
  expect(blocked).toEqual({ event: 'blocked', reason: 'identity_leak' });
  expect(missing).toMatchObject({ event: 'failed', reason: 'missing_recording', mode: 'replay' });
});

/** Every committed recording under a data root that holds its own case's identity: demo cases keep theirs in
 * cases/<case>/recordings/, generated and trap cases in recordings/<label>/<case>/ beside the label's summary.json. */
async function leakingRecordings(root: string) {
  const caseDirs = new Map<string, string>();
  for (const set of ['cases', 'generated', 'traps']) {
    for (const caseId of await readdir(join(root, set))) caseDirs.set(caseId, join(root, set, caseId));
  }
  const folders = [...caseDirs].map(([caseId, dir]) => ({ caseId, dir: join(dir, 'recordings') })).filter(({ dir }) => existsSync(dir));
  const generated = join(root, 'recordings');
  for (const label of existsSync(generated) ? await readdir(generated) : []) {
    for (const entry of await readdir(join(generated, label))) {
      if (entry !== 'summary.json') folders.push({ caseId: entry, dir: join(generated, label, entry) });
    }
  }
  const found: string[] = [];
  for (const { caseId, dir } of folders) {
    const caseDir = caseDirs.get(caseId);
    if (caseDir === undefined) throw new Error(`Recordings in ${dir} belong to no known case`);
    const identity = JSON.parse(await readFile(join(caseDir, 'identity.json'), 'utf8')) as Identity;
    for (const file of await readdir(dir)) {
      if (leaks(JSON.parse(await readFile(join(dir, file), 'utf8')), identity)) found.push(join(dir, file));
    }
  }
  return found;
}

/** A copy of the case folders, so a test can plant recordings without touching the committed tree. */
async function dataCopy() {
  const root = await mkdtemp(join(tmpdir(), 'data-'));
  await cp('data/cases', join(root, 'cases'), { recursive: true });
  await cp('data/generated', join(root, 'generated'), { recursive: true });
  await cp('data/traps', join(root, 'traps'), { recursive: true });
  return root;
}

// Spec 005 check 4: the same scan over every committed recording, against its own case's identity.
test('no committed recording holds its case identity', async () => {
  expect(await leakingRecordings('data')).toEqual([]);
});

// Spec 012 check 3: generated cases record under data/recordings/<label>/<case>/, so the scan reaches that root too.
test('the scan finds a leak planted under the generated-case recordings root', async () => {
  const root = await dataCopy();
  const identity = JSON.parse(await readFile(join(root, 'generated', 'gen-001', 'identity.json'), 'utf8')) as Identity;
  const planted = join(root, 'recordings', 'small', 'gen-001', 'planted.json');
  await mkdir(dirname(planted), { recursive: true });
  await writeFile(planted, JSON.stringify({ text: `Name: ${identity.name}` }));
  await writeFile(join(root, 'recordings', 'small', 'summary.json'), JSON.stringify({ label: 'small' }));
  expect(await leakingRecordings(root)).toEqual([planted]);
});

test('the scan fails on a recording whose case it cannot find', async () => {
  const root = await dataCopy();
  const orphan = join(root, 'recordings', 'small', 'gen-999', 'orphan.json');
  await mkdir(dirname(orphan), { recursive: true });
  await writeFile(orphan, '{}');
  await expect(leakingRecordings(root)).rejects.toThrow(/gen-999/);
});

// Review finding 1: a blocked fragment never reaches the endpoint, and the run's only line is the block's reason.
describe.each(FRAGMENTS)('the fragment %j', (planted) => {
  test.each(Object.entries(placements(planted)))('in a %s message leaves a reason-only log and no request', async (_kind, request) => {
    const runs = await mkdtemp(join(tmpdir(), 'runs-'));
    const { bodies, fetch } = endpoint();
    const settings = settingsFrom({ ...ENDPOINT_ENV, DOSE_DESK_MODE: 'record' });
    const model = modelFor(settings, {
      recordings: await mkdtemp(join(tmpdir(), 'recordings-')),
      identity: IDENTITY,
      log: runLog(runs, 'hard-01', IDENTITY),
      fetch,
    });
    await expect(generateText({ model, ...request })).rejects.toThrow(IdentityLeak);
    expect(bodies).toEqual([]);
    expect(await logLines(runs)).toEqual([{ event: 'blocked', reason: 'identity_leak' }]);
  });
});

const recordingsDir = () => mkdtemp(join(tmpdir(), 'recordings-'));

/** A path holding a file, so no folder can be made beneath it. */
async function fileAt() {
  const path = join(await recordingsDir(), 'blocker');
  await writeFile(path, '');
  return path;
}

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
  // A parent that is a file: record mode creates missing folders, so only a path it can't create fails the write.
  write_failed: async () => ({ mode: 'record' as const, recordings: join(await fileAt(), 'recordings'), fetch: endpoint().fetch }),
};

// Review finding 3: a failed call still leaves its run a record: exactly one line with mode, hash, elapsed time and
// a fixed reason, never the raw error or the request.
test.each(Object.entries(failures))('a fresh run failing with %s logs exactly one failure line', async (reason, setUp) => {
  const runs = await mkdtemp(join(tmpdir(), 'runs-'));
  const { mode, recordings, fetch } = { fetch: undefined, ...(await setUp()) };
  const model = modelFor(settingsFrom({ ...ENDPOINT_ENV, DOSE_DESK_MODE: mode }), {
    recordings,
    identity: IDENTITY,
    log: runLog(runs, 'hard-01', IDENTITY),
    fetch,
  });
  await expect(generateText({ model, prompt: PROMPT })).rejects.toThrow();
  expect(await logLines(runs)).toEqual([
    { event: 'failed', reason, mode, model: 'small', hash: expect.stringMatching(/^[0-9a-f]{64}$/), latencyMs: expect.any(Number) },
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
    log: runLog(runs, 'hard-01', IDENTITY),
    fetch: undefined,
  });
  await expect(generateText({ model, prompt: PROMPT })).rejects.toThrow(/^Recording [0-9a-f]{64} is not a valid model response$/);
  expect(await logLines(runs)).toEqual([
    { event: 'failed', reason: 'bad_recording', mode: 'replay', model: 'small', hash: expect.stringMatching(/^[0-9a-f]{64}$/), latencyMs: expect.any(Number) },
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
  const lines = await logLines(runs);
  expect(lines.map((line) => line.event)).toEqual(['run_started', 'blocked', 'run_finished']);
  expect(lines[1]).toEqual({ event: 'blocked', reason: 'identity_leak' });
  expect(leaks(lines, IDENTITY)).toBe(false);
});

const reply = (content: unknown[]) =>
  JSON.stringify({ content, finishReason: { unified: 'stop' }, usage: { inputTokens: {}, outputTokens: {} }, warnings: [] });
const toolCall = (toolName: string, input: unknown) => ({ type: 'tool-call', toolCallId: `c-${toolName}`, toolName, input: JSON.stringify(input) });
const eventsOf = (lines: Record<string, unknown>[], event: string) => lines.filter((line) => line.event === event);

// Spec 005 check 7 (invariant 11): the run log holds the inputs, each tool call and result, the knowledge versions,
// and the assessment's kind and verdict statuses, and the identity scan covers all of it.
test('a run logs its inputs, knowledge versions and the assessment it gave', async () => {
  const runs = await mkdtemp(join(tmpdir(), 'runs-'));
  assessCase('hard-01', 'data/cases', ['--runs', runs, '--answer', 'S1-L4=2025-04-03', '--travel', 'S1-L3']);
  const lines = await logLines(runs);
  expect(lines.map((line) => line.event)).toEqual(['run_started', 'model_call', 'tool_call', 'run_finished']);
  const booklet = createHash('sha256')
    .update(await readFile('data/cases/hard-01/booklet.txt'))
    .digest('hex');
  expect(lines[0]).toEqual({
    event: 'run_started',
    case: 'hard-01',
    booklet,
    child: JSON.parse(await readFile('data/cases/hard-01/child.json', 'utf8')),
    answers: [{ line: 'S1-L4', reading: '2025-04-03' }],
    travel: ['S1-L3'],
    approvals: [],
  });
  const [finished] = eventsOf(lines, 'run_finished');
  expect(finished!.knowledge).toContainEqual({ id: 'R2', version: 1 });
  expect(finished!.knowledge).toContainEqual({ id: 'alias:Priorix', version: 1 });
  expect(finished!.assessment).toMatchObject({ kind: 'assessed', verdicts: expect.arrayContaining([{ line: 'S1-L3', antigen: 'measles', status: 'counts' }]) });
  expect(finished!.narrative).toEqual(expect.any(String));
  expect(leaks(lines, IDENTITY)).toBe(false);
});

/** Replays hard-01 with the first reply given, recording the follow-up the loop asks for, and returns the second run. */
async function twoStepRun(first: unknown[], second: unknown[]) {
  const copy = await hard01Copy();
  await writeFile(copy.recordingPath, reply(first));
  const miss = assessCase('hard-01', copy.casesDir);
  const hash = miss.stderr.match(/No recording for request ([0-9a-f]{64})/)?.[1];
  if (hash) await writeFile(join(copy.recordings, `${hash}.json`), reply(second));
  const runs = await mkdtemp(join(tmpdir(), 'runs-'));
  const run = assessCase('hard-01', copy.casesDir, ['--runs', runs]);
  return { run, lines: await logLines(runs) };
}

test('tool calls and their results are logged, masked, and leave the assessment unchanged', async () => {
  const final = (
    JSON.parse(await readFile(join('data/cases/hard-01/recordings', (await readdir('data/cases/hard-01/recordings'))[0]!), 'utf8')) as { content: unknown[] }
  ).content;
  const { run, lines } = await twoStepRun(
    [toolCall('readBooklet', { source: 'S1' }), toolCall('requestClarification', { line: 'S1-L4', reason: 'day or month first' })],
    final,
  );
  expect(run.stdout).toBe(assessCase('hard-01').stdout);
  const calls = eventsOf(lines, 'tool_call');
  expect(calls.map((call) => call.tool)).toEqual(['readBooklet', 'requestClarification', 'answer']);
  expect(calls[0]!.output).toContainEqual({ line: 'S1-L1', text: 'Name: [REDACTED]  ID: [REDACTED]' });
  expect(calls[1]).toMatchObject({ input: { line: 'S1-L4', reason: 'day or month first' }, output: { acknowledged: true } });
  expect(leaks(lines, IDENTITY)).toBe(false);
});

test('an escalate call ends the run escalated with its reason, logged and scanned like every call', async () => {
  const { run, lines } = await twoStepRun([toolCall('escalate', { reason: 'the second date is unreadable', lines: ['S1-L4'] })], []);
  expect(JSON.parse(run.stdout)).toEqual({ kind: 'escalated', reason: 'agent_escalated', commentary: 'the second date is unreadable', lines: ['S1-L4'] });
  expect(eventsOf(lines, 'tool_call')).toEqual([
    { event: 'tool_call', tool: 'escalate', input: { reason: 'the second date is unreadable', lines: ['S1-L4'] } },
  ]);
  expect(eventsOf(lines, 'run_finished')[0]!.assessment).toEqual({ kind: 'escalated', reason: 'agent_escalated' });
  expect(leaks([run.stdout, lines], IDENTITY)).toBe(false);
});

// PR B review L1: every run leaves its outcome in the log: an escalation in run_finished, any other failure as one
// run_failed line with a fixed reason and none of the error's text.
test('a final answer that is not JSON is logged as an answer_unreadable escalation', async () => {
  const { run, lines } = await twoStepRun([{ type: 'text', text: 'Two doses are recorded.' }], []);
  expect(JSON.parse(run.stdout)).toEqual({ kind: 'escalated', reason: 'answer_unreadable', lines: [] });
  expect(lines.at(-1)).toMatchObject({ event: 'run_finished', assessment: { kind: 'escalated', reason: 'answer_unreadable' } });
});

test('a run that fails after the model step logs one run_failed line before the error propagates', async () => {
  const runs = await mkdtemp(join(tmpdir(), 'runs-'));
  const run = assessCase('hard-01', 'data/cases', ['--runs', runs, '--answer', 'S1-L2=2025-04-03']);
  expect(run.status).not.toBe(0);
  const lines = await logLines(runs);
  expect(lines.map((line) => line.event)).toEqual(['run_started', 'model_call', 'tool_call', 'run_failed']);
  expect(lines.at(-1)).toEqual({ event: 'run_failed', reason: 'error' });
});

// PR B verification, defect 1: free text the user submits, such as an approval's basis, could carry an identity value.
// Every log line is scanned before it is written; one that leaks is replaced by a fixed line and the run fails closed.
test('an identity value in an approval basis is never written, and the run fails closed', async () => {
  const approvals = join(await mkdtemp(join(tmpdir(), 'approvals-')), 'approvals.json');
  const approval = { item: { id: 'P2', version: 2 }, role: 'medical lead', basis: `Discussed with ${IDENTITY.name}`, date: '2026-12-17', simulated: true };
  await writeFile(approvals, JSON.stringify([approval]));
  const runs = await mkdtemp(join(tmpdir(), 'runs-'));
  const run = assessCase('hard-01', 'data/cases', ['--runs', runs, '--approvals', approvals]);
  expect(run.status).not.toBe(0);
  expect(run.stdout).toBe('');
  expect(leaks(run.stderr, IDENTITY)).toBe(false);
  const lines = await logLines(runs);
  expect(lines).toEqual([
    { event: 'redacted', of: 'run_started' },
    { event: 'run_failed', reason: 'error' },
  ]);
});

// Run-log PR re-review R1: the log scan covers only values from outside code, so a name token inside a word code
// writes (`rubella`, `conflicting-date`) never stops a run, while user input still fails closed.
test('a patient whose name tokens sit inside code-written words assesses and logs as any other', async () => {
  const copy = await hard01Copy();
  await writeFile(join(copy.casesDir, 'hard-01', 'identity.json'), JSON.stringify({ name: 'Ella Ting', id: 'T0000001A' }));
  await copy.editBooklet((text) => text.replace('Leo Marchetti', 'Ella Ting'));
  const runs = await mkdtemp(join(tmpdir(), 'runs-'));
  const run = assessCase('hard-01', copy.casesDir, ['--runs', runs]);
  expect(run.stdout).toBe(assessCase('hard-01').stdout);
  expect((await logLines(runs)).map((line) => line.event)).toEqual(['run_started', 'model_call', 'tool_call', 'run_finished']);
});

// Run-log PR re-review 2, R3: in run_started only the free text from outside code is scanned, the case name and each
// approval's basis; answers and travel hold line ids, dates and fixed words, and record keys are code's own words.
test('a patient named Sim assesses with an approval and an answer, logged as any other', async () => {
  const copy = await hard01Copy();
  await writeFile(join(copy.casesDir, 'hard-01', 'identity.json'), JSON.stringify({ name: 'Sim Marchetti', id: 'T0000001A' }));
  await copy.editBooklet((text) => text.replace('Leo Marchetti', 'Sim Marchetti'));
  const approvals = join(await mkdtemp(join(tmpdir(), 'approvals-')), 'approvals.json');
  const approval = { item: { id: 'P2', version: 2 }, role: 'medical lead', basis: 'Synthetic sign-off for the test', date: '2026-12-17', simulated: true };
  await writeFile(approvals, JSON.stringify([approval]));
  const options = ['--approvals', approvals, '--answer', 'S1-L4=2025-04-03'];
  const runs = await mkdtemp(join(tmpdir(), 'runs-'));
  const run = assessCase('hard-01', copy.casesDir, ['--runs', runs, ...options]);
  expect(run.status).toBe(0);
  expect(run.stdout).toBe(assessCase('hard-01', 'data/cases', options).stdout);
  expect((await logLines(runs)).map((line) => line.event)).toEqual(['run_started', 'model_call', 'tool_call', 'run_finished']);
});
