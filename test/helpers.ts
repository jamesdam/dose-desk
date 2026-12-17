import type { Antigen, Ruleset } from '../src/domain/types.js';
import { loadRuleset } from '../src/rules/load.js';
import type { CandidateDose } from '../src/rules/worlds.js';

export const MMR: Antigen[] = ['measles', 'mumps', 'rubella'];
export const VAR: Antigen[] = ['varicella'];
export const MMRV: Antigen[] = [...MMR, ...VAR];

export const ruleset = (): Ruleset => loadRuleset();

/** The ruleset with every proposed rule removed, or every proposed rule approved. */
export function withProposed(mode: 'removed' | 'approved'): Ruleset {
  const rs = loadRuleset();
  return {
    ...rs,
    rules:
      mode === 'removed'
        ? rs.rules.filter((r) => r.status === 'approved')
        : rs.rules.map((r) => ({ ...r, status: 'approved' as const, cite: { ...r.cite, ref: r.cite.ref ?? 'TEST' } })),
  };
}

export function dose(id: string, readings: string | string[], antigens: Antigen[], proposedMapping?: string): CandidateDose {
  return { id, readings: Array.isArray(readings) ? readings : [readings], antigens, ...(proposedMapping ? { proposedMapping } : {}) };
}
