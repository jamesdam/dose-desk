import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { runCase } from './run.ts';

const { positionals, values } = parseArgs({ allowPositionals: true, options: { cases: { type: 'string', default: 'data/cases' } } });
const [command, caseId] = positionals;
if (command !== 'assess' || caseId === undefined) {
  console.error('Usage: pnpm cli assess <case> [--cases <dir>]');
  process.exit(2);
}

// Every assessment, escalations included, goes to stdout with exit 0; errors such as a replay miss exit non-zero.
process.stdout.write(`${JSON.stringify(await runCase(join(values.cases, caseId)), null, 2)}\n`);
