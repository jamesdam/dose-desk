import { z } from 'zod';
import type { Antigen, ApprovedItem, KnowledgeItem, LineId, Table } from '../types.ts';
import modelProposals from './model-proposals.json' with { type: 'json' };

export type ProductId = 'Priorix' | 'M-M-R II' | 'VARIVAX';

/** Content per the product's label (ADR 0004). The SNOMED CT code records antigen content only, never product identity (QUESTIONS.md). */
export type Product = ApprovedItem & {
  readonly manufacturer: string;
  readonly antigens: readonly [Antigen, ...Antigen[]];
  readonly snomed: string;
};

/** What the model said when it proposed a name (spec 017): its own reason, and the masked booklet lines it read. */
export type ModelProposal = {
  readonly by: 'model';
  readonly reason: string;
  readonly evidence: readonly { readonly case: string; readonly line: LineId; readonly text: string }[];
};

/** A spelling seen in booklets, with its own status: an alias doesn't inherit its product's approval (ADR 0004). */
export type Alias = KnowledgeItem & { readonly text: string; readonly product: ProductKey; readonly proposal?: ModelProposal };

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
    manufacturer: 'GlaxoSmithKline Biologicals',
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

export const CURATED_ALIASES = {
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

const ProposalsFile = z.array(
  z.object({
    text: z.string().min(1),
    product: z.enum(Object.keys(PRODUCTS) as [ProductId, ...ProductId[]]),
    reason: z.string().min(1),
    evidence: z.array(z.object({ case: z.string().min(1), line: z.templateLiteral(['S1-L', z.number().int().positive()]), text: z.string().min(1) })).min(1),
  }),
);

/**
 * The model's proposed names (spec 017), read at the boundary: each joins the table as a proposed alias, which only flags
 * until a medical lead approves it (ADR 0006). A malformed file, or a name the curated table already has, fails loudly.
 */
export function aliasesFromModel(file: unknown): Readonly<Record<string, Alias>> {
  return Object.fromEntries(
    ProposalsFile.parse(file).map(({ text, product, reason, evidence }) => {
      const id = `alias:${text}`;
      if (Object.values(CURATED_ALIASES).some((alias) => alias.text === text)) throw new Error(`${id} is already in the product table`);
      const alias: Alias = {
        key: { id, version: 1 },
        status: 'proposed',
        silence: `Label silent: "${text}" does not occur in the ${product} label; proposed by the AI model`,
        text,
        product: PRODUCTS[product].key,
        proposal: { by: 'model', reason, evidence },
      };
      return [id, alias];
    }),
  );
}

/** The curated aliases and the model's proposals, which the medical lead reviews in the operations view. */
export const ALIASES = { ...CURATED_ALIASES, ...aliasesFromModel(modelProposals) };

/**
 * One alias per place it is written in the text as a run of whole whitespace-delimited tokens, so `M-M-R II` matches
 * but `M-M-R IIb` and `Priorix-Tetra` don't, and a name written twice is two mentions. Matching is case-sensitive,
 * so `MR` never matches `Mr` (ADR 0004).
 */
export function aliasesIn(text: string, table: Readonly<Record<string, Alias>> = ALIASES): Alias[] {
  return Object.values(table).flatMap((alias) => Array.from({ length: mentions(text, alias.text) }, () => alias));
}

/** How many times a name is written in the text as a run of whole whitespace-delimited tokens, letter case kept. */
export function mentions(text: string, name: string): number {
  const tokens = text.split(/\s+/);
  const run = name.split(' ');
  return tokens.filter((_, start) => run.every((token, offset) => tokens[start + offset] === token)).length;
}
