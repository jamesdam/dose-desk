import type { Line } from '../types.ts';

export function bookletLines(text: string): Line[] {
  return text
    .replace(/\r?\n$/, '')
    .split(/\r?\n/)
    .map((line, index) => ({ id: `S1-L${index + 1}`, text: line }));
}
