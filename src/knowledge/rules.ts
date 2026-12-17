import type { ApprovedItem } from '../types.ts';

export type IntervalRule = ApprovedItem & { readonly minIntervalDays: number };

export const R2: IntervalRule = {
  key: { id: 'R2', version: 1 },
  sources: [{ ref: 'Q5', quote: '2-dose series at least 4 weeks apart' }],
  status: 'approved',
  approval: { role: 'medical lead', basis: 'NCIS catch-up MMR minimum interval: 4 weeks = 28 days', date: '2026-12-17', simulated: true },
  minIntervalDays: 28,
};
