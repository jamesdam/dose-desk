import { spawnSync } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { cp, mkdtemp, readdir, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

/** Runs the CLI as a separate process with only the environment given (no inherited API keys), logging to a temporary directory. */
export function assessCase(caseId: string, casesDir = 'data/cases', options: readonly string[] = []) {
  const runs = mkdtempSync(join(tmpdir(), 'runs-'));
  const args = ['src/cli.ts', 'assess', caseId, '--cases', casesDir, '--runs', runs, ...options];
  const run = spawnSync(process.execPath, args, { encoding: 'utf8', env: {} });
  return { status: run.status, stdout: run.stdout, stderr: run.stderr };
}

/** The final JSON a recording's reply carries as its text. */
type Recording = { entries: Record<string, unknown>[]; narrative: string; [field: string]: unknown };
type Reply = { content: [{ type: 'text'; text: string }] };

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
      const recording = JSON.parse(reply.content[0].text) as Recording;
      edit(recording);
      reply.content[0].text = JSON.stringify(recording);
      await writeFile(recordingPath, JSON.stringify(reply));
    },
    async editBooklet(edit: (text: string) => string) {
      const path = join(casesDir, caseId, 'booklet.txt');
      await writeFile(path, edit(await readFile(path, 'utf8')));
    },
    /** Answers the request the case now makes, which has no recording yet, with the final JSON given. */
    async recordMissing(final: Recording) {
      const hash = assessCase(caseId, casesDir).stderr.match(/No recording for request ([0-9a-f]{64})/)?.[1];
      if (!hash) throw new Error(`${caseId} made no unrecorded request`);
      const reply = {
        content: [{ type: 'text', text: JSON.stringify(final) }],
        finishReason: { unified: 'stop' },
        usage: { inputTokens: {}, outputTokens: {} },
        warnings: [],
      };
      await writeFile(join(recordings, `${hash}.json`), JSON.stringify(reply));
    },
  };
}

export const hard01Copy = () => caseCopy('hard-01');
