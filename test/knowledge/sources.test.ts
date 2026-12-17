import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { ALIASES, PRODUCTS } from '../../src/knowledge/products.ts';
import { POLICIES } from '../../src/knowledge/policies.ts';
import { RULES } from '../../src/knowledge/rules.ts';

const KNOWLEDGE = [...Object.values(RULES), ...Object.values(PRODUCTS), ...Object.values(ALIASES)];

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
  const ids = [...KNOWLEDGE, ...Object.values(POLICIES)].map((item) => item.key.id);
  expect(new Set(ids).size).toBe(ids.length);
});

test('every quote lies inside the quoted text of the extract row its ref names', () => {
  const misquoted = KNOWLEDGE.flatMap((item) =>
    (item.status === 'approved' ? item.sources : [])
      .filter(({ ref, quote }) => !quotedTextByRef.get(ref)?.some((quoted) => quoted.includes(quote)))
      .map(({ ref, quote }) => `${item.key.id} ${ref}: ${quote}`),
  );
  expect(misquoted).toEqual([]);
});

// A matching quote can't catch a wrong number, but it can catch a threshold the source never states.
test("every approved rule's threshold wording lies inside one of its own quotes", () => {
  const unquoted = Object.values(RULES).flatMap((rule) =>
    rule.status === 'approved'
      ? rule.thresholdText
          .filter((threshold) => !rule.sources.some(({ quote }) => quote.includes(threshold)))
          .map((threshold) => `${rule.key.id}: ${threshold}`)
      : [],
  );
  expect(unquoted).toEqual([]);
});

// A precedent is not Singapore policy, but the medical lead must be able to read what it says.
test('every precedent a proposed rule names is a row of the extract with verbatim text', () => {
  const unsupported = Object.values(RULES).flatMap((rule) =>
    rule.status === 'proposed' ? rule.precedents.filter((ref) => !quotedTextByRef.get(ref)?.length).map((ref) => `${rule.key.id}: ${ref}`) : [],
  );
  expect(unsupported).toEqual([]);
});
