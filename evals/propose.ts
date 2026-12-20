import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { settingsFrom, type Settings } from '../src/agent/model.ts';
import { gather, proposalsIn, type Asked } from '../src/agent/propose.ts';
import { readIndex } from '../src/server/ops.ts';

const CASES = 'data/generated';
export const PROPOSALS = 'src/knowledge/model-proposals.json';

/** Spec 017: the model's proposed names over the generated cases, as the committed file holds them. */
export async function proposeAll(settings: Settings, runs: string): Promise<string> {
  const asked: Asked[] = [];
  for (const { case: id } of await readIndex(CASES)) {
    asked.push(...(await proposalsIn(join(CASES, id), { settings, recordings: join('data/recordings', `${settings.model}-proposals`, id), runs })));
  }
  const counts = new Map<string, number>();
  for (const { outcome } of asked) {
    const kind = outcome.kind === 'proposed' ? 'proposed' : outcome.why;
    counts.set(kind, (counts.get(kind) ?? 0) + 1);
  }
  process.stderr.write(`${asked.length} lines asked: ${[...counts].map(([kind, lines]) => `${kind} ${lines}`).join(', ')}\n`);
  return `${JSON.stringify(gather(asked), null, 2)}\n`;
}

if (import.meta.main) await writeFile(PROPOSALS, await proposeAll(settingsFrom({ DOSE_DESK_MODEL: 'small', ...process.env }), 'runs'));
