import { describe, expect, it } from 'vitest';
import { addDays } from '../../src/domain/dates.js';
import type { Antigen } from '../../src/domain/types.js';
import { assess, type CandidateDose } from '../../src/rules/worlds.js';
import { MMR, MMRV, VAR, ruleset, withProposed } from '../helpers.js';

/** Small seeded generator, so a failure reproduces exactly. */
function rng(seed: number) {
  return () => (seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31;
}

const DOB = '2022-06-15';
const AS_OF = '2026-12-17';

function randomHistory(r: () => number): CandidateDose[] {
  const products: Antigen[][] = [MMR, VAR, MMRV, ['measles'], ['measles', 'rubella']];
  const n = 1 + Math.floor(r() * 4);
  return Array.from({ length: n }, (_, i) => {
    const date = addDays(DOB, 200 + Math.floor(r() * 900));
    const readings = r() < 0.25 ? [date, addDays(date, 1 + Math.floor(r() * 60))].sort() : [date];
    return { id: `D${i + 1}`, readings: [...new Set(readings)].filter((d) => d <= AS_OF), antigens: products[Math.floor(r() * products.length)]! };
  }).filter((d) => d.readings.length > 0);
}

describe('invariant 3 [ambiguity-escalates]', () => {
  it('a settled verdict holds under every date reading', () => {
    const r = rng(7);
    for (let i = 0; i < 300; i++) {
      const doses = randomHistory(r);
      const a = assess({ dob: DOB, asOf: AS_OF, doses, ruleset: ruleset() });
      for (const out of a.doses.filter((d) => d.verdict !== 'needs_review')) {
        for (const d of doses.filter((x) => x.readings.length > 1)) {
          for (const reading of d.readings) {
            const pinned = doses.map((x) => (x.id === d.id ? { ...x, readings: [reading] } : x));
            const b = assess({ dob: DOB, asOf: AS_OF, doses: pinned, ruleset: ruleset() });
            expect(b.doses.find((x) => x.doseId === out.doseId && x.antigen === out.antigen)!.verdict).toBe(out.verdict);
          }
        }
      }
    }
  });
});

describe('invariant 6 [proposed-only-flags]', () => {
  it('a settled verdict is the same whether proposed rules are dropped or approved', () => {
    const r = rng(11);
    for (let i = 0; i < 300; i++) {
      const doses = randomHistory(r).map((d) => ({ ...d, readings: [d.readings[0]!] }));
      const a = assess({ dob: DOB, asOf: AS_OF, doses, ruleset: ruleset() });
      const dropped = assess({ dob: DOB, asOf: AS_OF, doses, ruleset: withProposed('removed') });
      const approved = assess({ dob: DOB, asOf: AS_OF, doses, ruleset: withProposed('approved') });
      for (const out of a.doses.filter((d) => d.verdict !== 'needs_review')) {
        const find = (x: typeof a) => x.doses.find((y) => y.doseId === out.doseId && y.antigen === out.antigen)!.verdict;
        expect(find(dropped)).toBe(out.verdict);
        // With every proposed rule approved there are no proposed dimensions, so this is a single world.
        expect(find(approved)).toBe(out.verdict);
      }
    }
  });
});

describe('invariant 9 [deterministic]', () => {
  it('same input gives byte-identical output, whatever the input order', () => {
    const r = rng(3);
    for (let i = 0; i < 50; i++) {
      const doses = randomHistory(r);
      const a = JSON.stringify(assess({ dob: DOB, asOf: AS_OF, doses, ruleset: ruleset() }));
      const b = JSON.stringify(assess({ dob: DOB, asOf: AS_OF, doses: [...doses].reverse(), ruleset: ruleset() }));
      expect(b).toBe(a);
    }
  });
});
