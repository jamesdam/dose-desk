import type { AliasId } from '../src/knowledge/products.ts';

/** A history in whole days from birth, so placing it at a visit needs no month arithmetic (spec 007, Plan). */
export type Template = {
  readonly id: string;
  readonly visitAge: number;
  readonly doses: readonly { readonly alias: AliasId; readonly age: number }[];
};

// Placeholders that give the renderer something to render; PR A2 replaces them with hand-labelled templates.
export const TEMPLATES: readonly Template[] = [
  {
    id: 'placeholder-mmr-twice',
    visitAge: 900,
    doses: [
      { alias: 'alias:Priorix', age: 400 },
      { alias: 'alias:M-M-R II', age: 800 },
    ],
  },
  {
    id: 'placeholder-mmr-and-varicella',
    visitAge: 500,
    doses: [
      { alias: 'alias:Priorix', age: 380 },
      { alias: 'alias:Varivax', age: 380 },
    ],
  },
];
