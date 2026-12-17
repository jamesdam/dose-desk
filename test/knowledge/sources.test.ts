import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { PRIORIX } from '../../src/knowledge/products.ts';
import { R2 } from '../../src/knowledge/rules.ts';

const KNOWLEDGE = [R2, PRIORIX];

/** The quoted text of each row in the extract, by ref: only text in quotation marks is verbatim. */
const quotedTextByRef = new Map(
  readFileSync(new URL('../../docs/ncis-extract.md', import.meta.url), 'utf8')
    .split('\n')
    .flatMap((row) => {
      const ref = /^\| ([QLF]\d+) \|/.exec(row)?.[1];
      return ref ? [[ref, [...row.matchAll(/"[^"]+"/g)].map(([quoted]) => quoted.slice(1, -1))] as const] : [];
    }),
);

test('each id has exactly one current version across all knowledge', () => {
  const ids = KNOWLEDGE.map((item) => item.key.id);
  expect(new Set(ids).size).toBe(ids.length);
});

test('every quote lies inside the quoted text of the extract row its ref names', () => {
  const misquoted = KNOWLEDGE.flatMap((item) =>
    item.sources
      .filter(({ ref, quote }) => !quotedTextByRef.get(ref)?.some((quoted) => quoted.includes(quote)))
      .map(({ ref, quote }) => `${item.key.id} ${ref}: ${quote}`),
  );
  expect(misquoted).toEqual([]);
});
