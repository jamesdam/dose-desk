import { readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { settingsFrom } from './agent/model.ts';
import { qualityOf } from './data/quality.ts';
import { answerFrom, travelFrom } from './decide/inputs.ts';
import { readApprovals, runCase } from './run.ts';

const { positionals, values } = parseArgs({
  allowPositionals: true,
  options: {
    cases: { type: 'string', default: 'data/cases' },
    approvals: { type: 'string' },
    answer: { type: 'string', multiple: true },
    travel: { type: 'string', multiple: true },
    runs: { type: 'string', default: 'runs' },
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
  // Every assessment, escalations included, goes to stdout with exit 0; errors such as a replay miss or an invalid
  // input exit non-zero.
  const inputs = {
    answers: (values.answer ?? []).map(answerFrom),
    travel: (values.travel ?? []).map(travelFrom),
    approvals: values.approvals === undefined ? [] : await readApprovals(values.approvals),
  };
  const agent = { settings: settingsFrom(process.env), runs: values.runs };
  process.stdout.write(`${JSON.stringify(await runCase(join(values.cases, caseId), inputs, agent), null, 2)}\n`);
} else {
  console.error(
    'Usage: pnpm cli assess <case> [--cases <dir>] [--approvals <file>] [--answer S1-L<n>=<date>]... [--travel S1-L<n>]... [--runs <dir>]\n       pnpm cli quality [<case>] [--cases <dir>]',
  );
  process.exit(2);
}
