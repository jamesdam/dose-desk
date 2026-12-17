import type { Rule, Table } from '../types.ts';

export type RuleId = 'R2';

export const R2 = {
  key: { id: 'R2', version: 1 },
  appliesTo: 'both',
  sources: [{ ref: 'Q5', quote: '2-dose series at least 4 weeks apart' }],
  status: 'approved',
  approval: { role: 'medical lead', basis: 'NCIS catch-up MMR minimum interval: 4 weeks = 28 days', date: '2026-12-17', simulated: true },
  minIntervalDays: 28,
} as const satisfies Rule & { readonly minIntervalDays: number };

export const RULES = { R2 } as const satisfies Table<RuleId, Rule>;
