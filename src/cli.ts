import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { readApprovals, runCase } from './run.ts';

const { positionals, values } = parseArgs({
  allowPositionals: true,
  options: { cases: { type: 'string', default: 'data/cases' }, approvals: { type: 'string' } },
});
const [command, caseId] = positionals;
if (command !== 'assess' || caseId === undefined) {
  console.error('Usage: pnpm cli assess <case> [--cases <dir>] [--approvals <file>]');
  process.exit(2);
}

// Every assessment, escalations included, goes to stdout with exit 0; errors such as a replay miss or an invalid
// approval exit non-zero.
const approvals = values.approvals === undefined ? [] : await readApprovals(values.approvals);
process.stdout.write(`${JSON.stringify(await runCase(join(values.cases, caseId), approvals), null, 2)}\n`);
