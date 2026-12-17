import { expect, test } from 'vitest';
import { PRIORIX, productsIn } from '../../src/knowledge/products.ts';

test('a product name matches only as a whole whitespace-delimited token', () => {
  expect(productsIn('MMR Priorix 03/04/2025')).toEqual([PRIORIX]);
  // Priorix-Tetra is a different product (MMRV); a hyphen is part of the token (ADR 0004).
  expect(productsIn('MMRV Priorix-Tetra 03/04/2025')).toEqual([]);
});
