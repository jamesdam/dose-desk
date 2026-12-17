import { expect, test } from 'vitest';
import { ALIASES, aliasesIn, PRODUCTS } from '../../src/knowledge/products.ts';

const words = (text: string) => ` ${text.toLowerCase().split(/\s+/).join(' ')} `;

test('an alias matches only as a run of whole whitespace-delimited tokens', () => {
  expect(aliasesIn('MMR M-M-R II 11 Feb 2025')).toEqual([ALIASES['alias:M-M-R II']]);
  expect(aliasesIn('MMR M-M-R 11 Feb 2025')).toEqual([]);
  expect(aliasesIn('MMR M-M-R IIb 11 Feb 2025')).toEqual([]);
  // Priorix-Tetra is a different product (MMRV); a hyphen is part of the token (ADR 0004).
  expect(aliasesIn('MMRV Priorix-Tetra 03/04/2025')).toEqual([]);
});

test('a proposed alias is matched and returned with its status and product', () => {
  const [alias] = aliasesIn('MMR MMR-II 03/04/2025');
  expect(alias && { key: alias.key, status: alias.status, product: alias.product }).toEqual({
    key: { id: 'alias:MMR-II', version: 1 },
    status: 'proposed',
    product: PRODUCTS['M-M-R II'].key,
  });
});

// An alias inherits approval only when it is its label's own name, letter case aside (QUESTIONS.md, alias case).
test("each approved alias is a word, ignoring case, of its product's label quote", () => {
  const unlabelled = Object.values(ALIASES)
    .filter((alias) => alias.status === 'approved')
    .filter((alias) => !PRODUCTS[alias.product.id].sources.some(({ quote }) => words(quote).includes(words(alias.text))))
    .map((alias) => alias.key.id);
  expect(unlabelled).toEqual([]);
});
