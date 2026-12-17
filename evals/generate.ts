import { mkdir, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { stream } from './random.ts';

const CASES = 300;

const json = (value: unknown) => `${JSON.stringify(value, null, 2)}\n`;

export async function generate(seed: number, out: string): Promise<void> {
  const cases = Array.from({ length: CASES }, (_, index) => {
    const visit = `2026-11-${String(stream(seed, String(index)).below(30) + 1).padStart(2, '0')}`;
    return { case: `gen-${String(index + 1).padStart(3, '0')}`, visit };
  });
  await rm(join(out, 'generated'), { recursive: true, force: true });
  await mkdir(join(out, 'generated'), { recursive: true });
  await writeFile(join(out, 'generated', 'index.json'), json(cases));
}
