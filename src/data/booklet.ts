import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { Line, RecollectionLine } from '../types.ts';

const linesOf = (text: string) => text.replace(/\r?\n$/, '').split(/\r?\n/);

export function bookletLines(text: string): Line[] {
  return linesOf(text).map((line, index) => ({ id: `S1-L${index + 1}`, text: line }));
}

/** The lines of `parent.txt`, the parent's recollection, as S2 (decision 3). */
export function recollectionLines(text: string): RecollectionLine[] {
  return linesOf(text).map((line, index) => ({ id: `S2-L${index + 1}`, text: line }));
}

/** S2, the parent's recollection; a case without `parent.txt` has none. */
export async function readRecollection(caseDir: string) {
  const text = await readFile(join(caseDir, 'parent.txt'), 'utf8').catch((error: NodeJS.ErrnoException) => {
    if (error.code === 'ENOENT') return undefined;
    throw error;
  });
  return text === undefined ? [] : recollectionLines(text);
}
