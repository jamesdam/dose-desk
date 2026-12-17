import { spawnSync } from 'node:child_process';
import { cp, mkdtemp, readdir, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

/** Runs the CLI as a separate process with only the environment given: no inherited API keys. */
export function assessCase(caseId: string, casesDir = 'data/cases', options: readonly string[] = []) {
  const run = spawnSync(process.execPath, ['src/cli.ts', 'assess', caseId, '--cases', casesDir, ...options], { encoding: 'utf8', env: {} });
  return { status: run.status, stdout: run.stdout, stderr: run.stderr };
}

type Recording = { entries: Record<string, unknown>[]; narrative: string };

/** Copies hard-01 to a temporary cases directory, keeping the recording under its original hash. */
export async function hard01Copy() {
  const casesDir = await mkdtemp(join(tmpdir(), 'cases-'));
  await cp('data/cases/hard-01', join(casesDir, 'hard-01'), { recursive: true });
  const recordings = join(casesDir, 'hard-01', 'recordings');
  const [file] = (await readdir(recordings)).filter((name) => name.endsWith('.json'));
  const recordingPath = join(recordings, String(file));
  return {
    casesDir,
    async editRecording(edit: (recording: Recording) => void) {
      const recording = JSON.parse(await readFile(recordingPath, 'utf8')) as Recording;
      edit(recording);
      await writeFile(recordingPath, JSON.stringify(recording));
    },
    async editBooklet(edit: (text: string) => string) {
      const path = join(casesDir, 'hard-01', 'booklet.txt');
      await writeFile(path, edit(await readFile(path, 'utf8')));
    },
  };
}
