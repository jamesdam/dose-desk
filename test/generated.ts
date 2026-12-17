import { cp, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { bookletLines } from '../src/data/booklet.ts';
import { dosePointers } from '../src/decide/verify.ts';
import { assessByCode } from '../src/run.ts';

/** The committed S5a cases, read from data/generated/ only, never from ground truth (invariant 8). */
export const generatedIds = async () =>
  (await readdir('data/generated', { withFileTypes: true }))
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort();

/** The line ids an S5a case's dose pointers name, read from its booklet. */
export const dosePointerIds = async (id: string) =>
  dosePointers(bookletLines(await readFile(join('data/generated', id, 'booklet.txt'), 'utf8'))).map((line) => line.id);

const NO_INPUTS = { answers: [], travel: [], approvals: [] };

/** Assesses an S5a case through the code reader. An edited booklet is assessed from a copy of the case, so one path serves both. */
export async function assessGenerated(id: string, edit?: (booklet: string) => string) {
  const caseDir = join('data/generated', id);
  if (edit === undefined) return assessByCode(caseDir, NO_INPUTS);
  const copy = await mkdtemp(join(tmpdir(), `${id}-`));
  try {
    await cp(caseDir, copy, { recursive: true });
    await writeFile(join(copy, 'booklet.txt'), edit(await readFile(join(caseDir, 'booklet.txt'), 'utf8')));
    return await assessByCode(copy, NO_INPUTS);
  } finally {
    await rm(copy, { recursive: true });
  }
}
