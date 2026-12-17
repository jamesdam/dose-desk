import type { Line, RecollectionLine } from '../types.ts';

const linesOf = (text: string) => text.replace(/\r?\n$/, '').split(/\r?\n/);

export function bookletLines(text: string): Line[] {
  return linesOf(text).map((line, index) => ({ id: `S1-L${index + 1}`, text: line }));
}

/** The lines of `parent.txt`, the parent's recollection, as S2 (decision 3). */
export function recollectionLines(text: string): RecollectionLine[] {
  return linesOf(text).map((line, index) => ({ id: `S2-L${index + 1}`, text: line }));
}
