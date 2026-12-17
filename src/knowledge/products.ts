import type { Antigen, ApprovedItem } from '../types.ts';

export type Product = ApprovedItem & { readonly name: string; readonly antigens: readonly Antigen[] };

export const PRIORIX: Product = {
  key: { id: 'Priorix', version: 1 },
  source: {
    document: 'PRIORIX package insert, US Food and Drug Administration',
    section: '1 Indications and Usage',
    url: 'https://www.fda.gov/media/189623/download',
    quote:
      'PRIORIX is a vaccine indicated for active immunization for the prevention of measles, mumps, and rubella in individuals 12 months of age and older.',
  },
  status: 'approved',
  approval: { role: 'medical lead', basis: 'Product content per its package insert; not Singapore schedule policy', date: '2026-12-17', simulated: true },
  name: 'Priorix',
  antigens: ['measles', 'mumps', 'rubella'],
};

const PRODUCTS: readonly Product[] = [PRIORIX];

export function productsIn(text: string): Product[] {
  const tokens = text.split(/\s+/);
  return PRODUCTS.filter((product) => tokens.includes(product.name));
}
