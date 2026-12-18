import { readdir } from 'node:fs/promises';
import { basename, join } from 'node:path';
import { parseArgs } from 'node:util';
import { settingsFrom } from './agent/model.ts';
import { qualityOf } from './data/quality.ts';
import { answerFrom, travelFrom } from './decide/inputs.ts';
import { inCase, readApprovals, runCase } from './run.ts';

const { positionals, values } = parseArgs({
  allowPositionals: true,
  options: {
    cases: { type: 'string', default: 'data/cases' },
    approvals: { type: 'string' },
    answer: { type: 'string', multiple: true },
    travel: { type: 'string', multiple: true },
    runs: { type: 'string', default: 'runs' },
    recordings: { type: 'string' },
  },
});
const [command, caseId] = positionals;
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
} else if (command === 'assess' && caseId !== undefined) {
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
  const agent = { settings, runs: values.runs, recordingsOf };
  process.stdout.write(`${JSON.stringify(await runCase(join(values.cases, caseId), inputs, agent), null, 2)}\n`);
} else {
  console.error(
    'Usage: pnpm cli assess <case> [--cases <dir>] [--approvals <file>] [--answer S1-L<n>=<date>]... [--travel S1-L<n>]... [--runs <dir>] [--recordings <root>]\n       pnpm cli quality [<case>] [--cases <dir>]',
  );
  process.exit(2);
}
