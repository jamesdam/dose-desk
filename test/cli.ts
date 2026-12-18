import { spawnSync } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { cp, mkdtemp, readdir, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

/** Runs the CLI as a separate process with only the environment given (no inherited API keys), logging to a temporary directory. */
export function assessCase(caseId: string, casesDir = 'data/cases', options: readonly string[] = [], runs = mkdtempSync(join(tmpdir(), 'runs-'))) {
  const args = ['src/cli.ts', 'assess', caseId, '--cases', casesDir, '--runs', runs, ...options];
  const run = spawnSync(process.execPath, args, { encoding: 'utf8', env: {} });
  return { status: run.status, stdout: run.stdout, stderr: run.stderr };
}

/** The final JSON a recording's reply carries as its `answer` call's arguments. */
type Recording = { entries: Record<string, unknown>[]; narrative: string; [field: string]: unknown };
type Reply = { content: [{ type: 'tool-call'; toolName: 'answer'; input: string }] };
/** A tool call a recording asks for, its input as the JSON text a reply carries. */
type ToolCall = { toolName: string; input: string };

/** Copies a case to a temporary cases directory, keeping its recording under its original hash. */
export async function caseCopy(caseId: string) {
  const casesDir = await mkdtemp(join(tmpdir(), 'cases-'));
  await cp(`data/cases/${caseId}`, join(casesDir, caseId), { recursive: true });
  const recordings = join(casesDir, caseId, 'recordings');
  const [file] = (await readdir(recordings)).filter((name) => name.endsWith('.json'));
  const recordingPath = join(recordings, String(file));
  return {
    casesDir,
    recordings,
    recordingPath,
    async editRecording(edit: (recording: Recording) => void) {
      const reply = JSON.parse(await readFile(recordingPath, 'utf8')) as Reply;
      const recording = JSON.parse(reply.content[0].input) as Recording;
      edit(recording);
      reply.content[0].input = JSON.stringify(recording);
      await writeFile(recordingPath, JSON.stringify(reply));
    },
    async editBooklet(edit: (text: string) => string) {
      const path = join(casesDir, caseId, 'booklet.txt');
      await writeFile(path, edit(await readFile(path, 'utf8')));
    },
    /** Answers the request the case now makes, which has no recording yet, with the final JSON given or with tool calls. */
    async recordMissing(final: Recording | ToolCall[]) {
      const hash = assessCase(caseId, casesDir).stderr.match(/No recording for request ([0-9a-f]{64})/)?.[1];
      if (!hash) throw new Error(`${caseId} made no unrecorded request`);
      const calls = Array.isArray(final) ? final : [{ toolName: 'answer', input: JSON.stringify(final) }];
      const content = calls.map((call, index) => ({ type: 'tool-call', toolCallId: `c${index}`, ...call }));
      const reply = { content, finishReason: { unified: 'tool-calls' }, usage: { inputTokens: {}, outputTokens: {} }, warnings: [] };
      await writeFile(join(recordings, `${hash}.json`), JSON.stringify(reply));
    },
  };
}

export const hard01Copy = () => caseCopy('hard-01');
