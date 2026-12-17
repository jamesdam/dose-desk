import type { ApprovedItem } from '../types.ts';

export type IntervalRule = ApprovedItem & { readonly minIntervalDays: number };

export const R2: IntervalRule = {
  key: { id: 'R2', version: 1 },
  source: {
    document: 'National Childhood Immunisation Schedule, updated 12 October 2026',
    section: 'p3, MMR and Varicella (VAR), Catch-up MMR (docs/ncis-extract.md Q5)',
    url: 'https://isomer-user-content.by.gov.sg/18/34009f97-7100-4624-8eba-89fd5a2b4e3d/NCIS_October%202026.pdf',
    quote: '2-dose series at least 4 weeks apart',
  },
  status: 'approved',
  approval: { role: 'medical lead', basis: 'NCIS catch-up MMR minimum interval: 4 weeks = 28 days', date: '2026-12-17', simulated: true },
  minIntervalDays: 28,
};
