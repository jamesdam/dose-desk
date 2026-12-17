import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { answerFrom, travelFrom } from './decide/inputs.ts';
import { readApprovals, runCase } from './run.ts';

const { positionals, values } = parseArgs({
  allowPositionals: true,
  options: {
    cases: { type: 'string', default: 'data/cases' },
    approvals: { type: 'string' },
    answer: { type: 'string', multiple: true },
    travel: { type: 'string', multiple: true },
  },
});
const [command, caseId] = positionals;
if (command !== 'assess' || caseId === undefined) {
  console.error('Usage: pnpm cli assess <case> [--cases <dir>] [--approvals <file>] [--answer S1-L<n>=<date>]... [--travel S1-L<n>]...');
  process.exit(2);
}

// Every assessment, escalations included, goes to stdout with exit 0; errors such as a replay miss or an invalid
// input exit non-zero.
const inputs = {
  answers: (values.answer ?? []).map(answerFrom),
  travel: (values.travel ?? []).map(travelFrom),
  approvals: values.approvals === undefined ? [] : await readApprovals(values.approvals),
};
process.stdout.write(`${JSON.stringify(await runCase(join(values.cases, caseId), inputs), null, 2)}\n`);
