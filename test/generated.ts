import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { readChild } from '../src/data/child.ts';
import { decide } from '../src/decide/inputs.ts';
import { mayRecordDose, verify } from '../src/decide/verify.ts';
import { readIdentity, sourcesOf } from '../src/run.ts';

/** The committed S5a cases, read from data/generated/ only, never from ground truth (invariant 8). */
export const generatedIds = async () =>
  (await readdir('data/generated', { withFileTypes: true }))
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort();

/**
 * Assesses an S5a case with code pointing at every booklet line that may record a dose, as a stand-in for the model:
 * generated cases have no recordings (spec 008, exercising generated cases). A test may edit the booklet text in memory.
 */
export async function assessGenerated(id: string, edit: (booklet: string) => string = (booklet) => booklet) {
  const caseDir = join('data/generated', id);
  const booklet = edit(await readFile(join(caseDir, 'booklet.txt'), 'utf8'));
  const { lines, maskedLines, recollection } = await sourcesOf(caseDir, booklet, await readIdentity(join(caseDir, 'identity.json')));
  const entries = lines.flatMap((line, index) =>
    index > 0 && mayRecordDose(line.text) ? [{ source: 'S1', line: index + 1, text: maskedLines[index]!.text }] : [],
  );
  const verified = verify({ entries }, lines, maskedLines, recollection);
  if (verified.kind !== 'verified') return verified;
  return decide(verified, await readChild(join(caseDir, 'child.json')), { answers: [], travel: [], approvals: [] });
}
