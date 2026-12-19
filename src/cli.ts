import { existsSync } from 'node:fs';
import { readdir } from 'node:fs/promises';
import { basename, join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { settingsFrom } from './agent/model.ts';
import { qualityOf } from './data/quality.ts';
import { answerFrom, travelFrom } from './decide/inputs.ts';
import { inCase, readApprovals, runCase } from './run.ts';

const USAGE =
  'Usage: pnpm cli assess <case> [--cases <dir>] [--approvals <file>] [--answer S1-L<n>=<date>]... [--travel S1-L<n>]... [--runs <dir>] [--recordings <root>] | pnpm cli quality [<case>] [--cases <dir>]';

/** The committed recordings of the generated cases, filed by label and case (spec 012). */
const COMMITTED = { cases: 'data/generated', label: 'small', recordings: 'data/recordings' };

const quoted = (text: string) => (/^[\w@%+=:,./-]+$/.test(text) ? text : `'${text.replaceAll("'", "'\\''")}'`);

try {
  const { positionals, values } = parseArgs({
    allowPositionals: true,
    options: {
      cases: { type: 'string', default: 'data/cases' },
      approvals: { type: 'string' },
      answer: { type: 'string', multiple: true },
      travel: { type: 'string', multiple: true },
      runs: { type: 'string' },
      recordings: { type: 'string' },
    },
  });
  const [command, caseId, ...extra] = positionals;
  const assessOnly = [values.approvals, values.answer, values.travel, values.runs, values.recordings];
  if (
    extra.length > 0 ||
    // A case is a directory name under --cases, so one with a separator or `..` would reach outside it.
    (caseId !== undefined && (caseId === '..' || /[\\/]/.test(caseId))) ||
    (command === 'quality' && assessOnly.some((option) => option !== undefined)) ||
    (command === 'assess' && caseId === undefined) ||
    (command !== 'assess' && command !== 'quality')
  ) {
    console.error(USAGE);
    process.exit(2);
  }
  if (command === 'quality') {
    const ids =
      caseId === undefined
        ? (await readdir(values.cases, { withFileTypes: true }))
            .filter((entry) => entry.isDirectory())
            .map((entry) => entry.name)
            .sort()
        : [caseId];
    // One case at a time, so a large cases directory never holds many files open.
    const records = [];
    for (const id of ids) records.push(await qualityOf(join(values.cases, id)));
    process.stdout.write(`${JSON.stringify(caseId === undefined ? records : records[0], null, 2)}\n`);
  } else {
    // The label is checked before any file is read (spec 012 check 1).
    const settings = settingsFrom(process.env);
    // Every assessment, escalations included, goes to stdout with exit 0; errors such as a replay miss or an invalid
    // input exit non-zero.
    const inputs = {
      answers: (values.answer ?? []).map(answerFrom),
      travel: (values.travel ?? []).map(travelFrom),
      approvals: values.approvals === undefined ? [] : await readApprovals(values.approvals),
    };
    const { recordings } = values;
    // Generated cases' recordings live apart from the generator's output, filed by label and case (spec 012).
    const recordingsOf = recordings === undefined ? inCase : (caseDir: string) => join(recordings, settings.model, basename(caseDir));
    const agent = { settings, runs: values.runs ?? 'runs', recordingsOf };
    const caseDir = join(values.cases, caseId!);
    if (!existsSync(caseDir)) throw new Error(`unknown case ${caseId}: there is no ${caseDir}`);
    try {
      process.stdout.write(`${JSON.stringify(await runCase(caseDir, inputs, agent), null, 2)}\n`);
    } catch (error) {
      // The agent's replay miss names a request hash; the person needs the case, the label and what to run instead.
      if (settings.mode !== 'replay' || !(error instanceof Error) || !error.message.startsWith('No recording for request')) throw error;
      const missing = `${caseId} has no recording for the ${settings.model} label at ${recordingsOf(caseDir)}: ${error.message}`;
      const sameCommand = settings.model === COMMITTED.label && recordings !== undefined && resolve(recordings) === resolve(COMMITTED.recordings);
      if (resolve(values.cases) !== resolve(COMMITTED.cases) || sameCommand) throw new Error(missing, { cause: error });
      const options = [
        ['--cases', [values.cases]],
        ['--approvals', values.approvals === undefined ? [] : [values.approvals]],
        ['--answer', values.answer ?? []],
        ['--travel', values.travel ?? []],
        ['--runs', values.runs === undefined ? [] : [values.runs]],
        ['--recordings', [COMMITTED.recordings]],
      ] as const;
      const printed = options.flatMap(([flag, given]) => given.flatMap((value) => [flag, quoted(value)])).join(' ');
      throw new Error(
        `${missing}; to replay the committed recordings, run: DOSE_DESK_MODEL=${COMMITTED.label} pnpm --silent cli assess ${quoted(caseId!)} ${printed}`,
        { cause: error },
      );
    }
  }
} catch (error) {
  if ((error as { code?: string }).code === 'ERR_PARSE_ARGS_INVALID_OPTION_VALUE') {
    console.error(USAGE);
    process.exit(2);
  }
  // Bad input, a missing file or a missing recording is the person's to fix: one line, no stack.
  console.error(error instanceof Error ? error.message.split('\n')[0] : String(error));
  process.exit(1);
}
