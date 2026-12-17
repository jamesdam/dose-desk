import type { Antigen, ApprovedItem, KnowledgeItem, Table } from '../types.ts';

export type ProductId = 'Priorix' | 'M-M-R II' | 'VARIVAX';

/** Content per the product's label (ADR 0004). The SNOMED CT code records antigen content only, never product identity (QUESTIONS.md). */
export type Product = ApprovedItem & {
  readonly manufacturer: string;
  readonly antigens: readonly [Antigen, ...Antigen[]];
  readonly snomed: string;
};

/** A spelling seen in booklets, with its own status: an alias doesn't inherit its product's approval (ADR 0004). */
export type Alias = KnowledgeItem & { readonly text: string; readonly product: ProductKey };

const signedOff = (basis: string) => ({ role: 'medical lead', basis, date: '2026-12-17', simulated: true }) as const;

const PRIORIX_LABEL = {
  ref: 'L1',
  quote: 'PRIORIX is a vaccine indicated for active immunization for the prevention of measles, mumps, and rubella in individuals 12 months of age and older.',
} as const;
const MMR_II_LABEL = {
  ref: 'L2',
  quote: 'M-M-R II is a vaccine indicated for active immunization for the prevention of measles, mumps, and rubella in individuals 12 months of age and older.',
} as const;
const VARIVAX_LABEL = {
  ref: 'L3',
  quote: 'VARIVAX is a vaccine indicated for active immunization for the prevention of varicella in individuals 12 months of age and older.',
} as const;

const contentBasis = 'Product content per its package insert; not Singapore schedule policy';
const nameBasis = "The label's own product name, letter case aside";

export const PRODUCTS = {
  Priorix: {
    key: { id: 'Priorix', version: 1 },
    sources: [PRIORIX_LABEL],
    status: 'approved',
    approval: signedOff(contentBasis),
    manufacturer: 'GlaxoSmithKline Biologicals SA',
    antigens: ['measles', 'mumps', 'rubella'],
    snomed: '871831003',
  },
  'M-M-R II': {
    key: { id: 'M-M-R II', version: 1 },
    sources: [MMR_II_LABEL],
    status: 'approved',
    approval: signedOff(contentBasis),
    manufacturer: 'Merck Sharp & Dohme LLC',
    antigens: ['measles', 'mumps', 'rubella'],
    snomed: '871831003',
  },
  VARIVAX: {
    key: { id: 'VARIVAX', version: 1 },
    sources: [VARIVAX_LABEL],
    status: 'approved',
    approval: signedOff(contentBasis),
    manufacturer: 'Merck Sharp & Dohme LLC',
    antigens: ['varicella'],
    snomed: '871919004',
  },
} as const satisfies Table<ProductId, Product>;

/** Only a key that is in the table, so an alias can't point at a version that doesn't exist (ADR 0011). */
export type ProductKey = (typeof PRODUCTS)[ProductId]['key'];

export type AliasId = 'alias:Priorix' | 'alias:M-M-R II' | 'alias:Varivax' | 'alias:MMR-II';

export const ALIASES = {
  'alias:Priorix': {
    key: { id: 'alias:Priorix', version: 1 },
    sources: [PRIORIX_LABEL],
    status: 'approved',
    approval: signedOff(nameBasis),
    text: 'Priorix',
    product: PRODUCTS.Priorix.key,
  },
  'alias:M-M-R II': {
    key: { id: 'alias:M-M-R II', version: 1 },
    sources: [MMR_II_LABEL],
    status: 'approved',
    approval: signedOff(nameBasis),
    text: 'M-M-R II',
    product: PRODUCTS['M-M-R II'].key,
  },
  'alias:Varivax': {
    key: { id: 'alias:Varivax', version: 1 },
    sources: [VARIVAX_LABEL],
    status: 'approved',
    approval: signedOff(nameBasis),
    text: 'Varivax',
    product: PRODUCTS.VARIVAX.key,
  },
  'alias:MMR-II': {
    key: { id: 'alias:MMR-II', version: 1 },
    status: 'proposed',
    silence: 'Label silent: "MMR-II" does not occur in the M-M-R II label (searched 2026-12-17)',
    text: 'MMR-II',
    product: PRODUCTS['M-M-R II'].key,
  },
} as const satisfies Table<AliasId, Alias>;

/**
 * One alias per place it is written in the text as a run of whole whitespace-delimited tokens, so `M-M-R II` matches
 * but `M-M-R IIb` and `Priorix-Tetra` don't, and a name written twice is two mentions. Matching is case-sensitive,
 * so `MR` never matches `Mr` (ADR 0004).
 */
export function aliasesIn(text: string): Alias[] {
  const tokens = text.split(/\s+/);
  return Object.values(ALIASES).flatMap((alias) => {
    const run = alias.text.split(' ');
    return tokens.filter((_, start) => run.every((token, offset) => tokens[start + offset] === token)).map(() => alias);
  });
}
