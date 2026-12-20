// Compile-time checks for the knowledge types (spec 002, check 1). `tsc` compiles this file and the test runner ignores it:
// each `@ts-expect-error` fails the typecheck if the line below it ever compiles. Exports only keep the fixtures referenced.
import { R2 } from '../../src/knowledge/rules.ts';
import type { Product, ProductKey } from '../../src/knowledge/products.ts';
import type { Citation, Rule, Table, Verdict } from '../../src/types.ts';
import type { RuleExamples } from './rule-examples.ts';

const key = { id: 'X1', version: 1 } as const;
const sources: readonly [Citation] = [{ ref: 'Q5', quote: '2-dose series at least 4 weeks apart' }];
const approval = { role: 'medical lead', basis: 'Fixture basis', date: '2026-12-17', simulated: true } as const;

export const approved = { key, appliesTo: 'both', status: 'approved', sources, approval, thresholdText: ['4 weeks'] } satisfies Rule;
export const proposed: Rule = {
  key,
  appliesTo: 'past dose',
  status: 'proposed',
  silence: 'NCIS silent: fixture gap',
  precedents: ['F1'],
  proposes: 'Fixture proposal',
};
export const filed: Table<'X1', Rule> = { X1: approved };

// @ts-expect-error an approved item needs an approval
export const noApproval: Rule = { key, appliesTo: 'both', status: 'approved', sources, thresholdText: ['4 weeks'] };
// @ts-expect-error an approval needs a basis
export const noBasis: Rule = { ...approved, approval: { role: 'medical lead', date: '2026-12-17', simulated: true } };
// @ts-expect-error an approval needs a role
export const noRole: Rule = { ...approved, approval: { basis: 'Fixture basis', date: '2026-12-17', simulated: true } };
// @ts-expect-error an approval needs a date
export const noDate: Rule = { ...approved, approval: { role: 'medical lead', basis: 'Fixture basis', simulated: true } };
// @ts-expect-error a proposed item needs a note saying which source is silent
export const noSilence: Rule = { key, appliesTo: 'past dose', status: 'proposed', precedents: ['F1'] };
// @ts-expect-error a proposed item has no approval
export const proposedWithApproval: Rule = { ...proposed, approval };
// @ts-expect-error a proposed rule names its external precedent
export const noPrecedent: Rule = { key, appliesTo: 'past dose', status: 'proposed', silence: 'NCIS silent: fixture gap' };
// @ts-expect-error a table entry's key is its item's id
export const misfiled: Table<'X1', Rule> = { X1: { ...approved, key: { id: 'X2', version: 1 } } };
const flagCases = [
  { dob: '2024-03-10', doses: [], visit: '2025-01-15', flag: false },
  { dob: '2024-03-10', doses: [], visit: '2025-01-16', flag: true },
] as const;
// @ts-expect-error R1 plans a due date, so its pair can't carry flag outcomes
export const r1Flags: RuleExamples['R1'] = { kind: 'due date', cites: 'Q4', cases: flagCases };

const label = { key, status: 'approved', sources: [{ ref: 'L1', quote: 'PRIORIX' }], approval, manufacturer: 'Fixture maker', snomed: '871831003' } as const;
export const product: Product = { ...label, antigens: ['measles'] };
// @ts-expect-error a product contains at least one antigen
export const noAntigens: Product = { ...label, antigens: [] };

export const currentKey: ProductKey = { id: 'Priorix', version: 1 };
// @ts-expect-error a product key names a version that exists
export const staleKey: ProductKey = { id: 'Priorix', version: 99 };

export function reassign() {
  // @ts-expect-error knowledge is readonly
  R2.minIntervalDays = 29;
}

// Spec 003 check 3: a verdict is a derived fact, so it can't exist without its why-trace (ADR 0011).
const settled = { line: 'S1-L4', antigen: 'measles', status: 'counts' } as const;
export const traced: Verdict = {
  ...settled,
  because: {
    rules: [{ id: 'R2', version: 1 }],
    lines: ['S1-L3', 'S1-L4'],
    product: { id: 'Priorix', version: 1 },
    alias: { id: 'alias:Priorix', version: 1 },
    dimensions: [],
  },
};
// @ts-expect-error a verdict without its because trace doesn't compile
export const untraced: Verdict = settled;
