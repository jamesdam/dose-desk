import { expect, test } from 'vitest';
import { aliasesFromModel, aliasesIn, CURATED_ALIASES, PRODUCTS } from '../../src/knowledge/products.ts';

const PRIORIKS = {
  text: 'Prioriks',
  product: 'Priorix',
  reason: 'A transliteration of Priorix.',
  evidence: [{ case: 'gen-001', line: 'S1-L3', text: 'SRP Prioriks 14/10/2026 Lot WT562H' }],
};

// Spec 017 check 4, ADR 0006: a name the model proposes joins the table as proposed knowledge, so it only flags.
test("a model proposal joins the product table as a proposed alias marked as the model's", () => {
  const table = aliasesFromModel([PRIORIKS]);
  expect(table['alias:Prioriks']).toEqual({
    key: { id: 'alias:Prioriks', version: 1 },
    status: 'proposed',
    silence: 'Label silent: "Prioriks" does not occur in the Priorix label; proposed by the AI model',
    text: 'Prioriks',
    product: PRODUCTS.Priorix.key,
    proposal: { by: 'model', reason: PRIORIKS.reason, evidence: PRIORIKS.evidence },
  });
  expect(aliasesIn('SRP Prioriks 31/10/2026', { ...CURATED_ALIASES, ...table }).map((alias) => alias.key.id)).toEqual(['alias:Prioriks']);
});

// The file is an input to the knowledge table: a malformed one fails loudly instead of dropping a proposal.
test.each([
  ['a product outside the catalogue', { ...PRIORIKS, product: 'Priorix-Tetra' }],
  ['no evidence', { ...PRIORIKS, evidence: [] }],
  ['an empty name', { ...PRIORIKS, text: '' }],
  ['a name already in the table', { ...PRIORIKS, text: 'Priorix' }],
])('a proposals file with %s is refused', (_kind, proposal) => {
  expect(() => aliasesFromModel([proposal])).toThrow();
});
