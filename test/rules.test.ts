import { describe, expect, it } from 'vitest';
import { assess } from '../src/rules/worlds.js';
import { validateRuleset } from '../src/rules/load.js';
import { MMR, MMRV, VAR, dose, ruleset } from './helpers.js';

const DOB = '2024-02-10';
const AS_OF = '2026-12-17';
const run = (doses: ReturnType<typeof dose>[], asOf = AS_OF, dob = DOB) => assess({ dob, asOf, doses, ruleset: ruleset() });
const verdict = (a: ReturnType<typeof run>, doseId: string, antigen: string) => a.doses.find((d) => d.doseId === doseId && d.antigen === antigen)!;
const plan = (a: ReturnType<typeof run>, antigen: string) => a.plan.find((p) => p.antigen === antigen)!;

describe('routine history', () => {
  const a = run([dose('D1', '2025-02-12', MMR), dose('D2', '2025-02-12', VAR), dose('D3', '2025-05-12', MMRV)]);

  it('counts on-schedule doses and completes the series', () => {
    for (const ag of ['measles', 'mumps', 'rubella']) {
      expect(verdict(a, 'D1', ag).verdict).toBe('counts');
      expect(verdict(a, 'D3', ag).verdict).toBe('counts');
      expect(plan(a, ag).status).toBe('complete');
    }
    expect(verdict(a, 'D3', 'varicella').verdict).toBe('counts');
    expect(plan(a, 'varicella').status).toBe('complete');
  });

  it('cites a rule for every verdict', () => {
    for (const d of a.doses) expect(d.reasons.length).toBeGreaterThan(0);
  });
});

describe("the brief's hard case: an ambiguous second measles date", () => {
  // D1 on 3 May 2025. D2 written "24/05/2025" is unambiguous (3 weeks later);
  // "07/05/2025" can be 7 May (4 days later) or 5 July (2 months later).
  it('3 weeks apart does not count', () => {
    const a = run([dose('D1', '2025-05-03', MMR), dose('D2', '2025-05-24', MMR)]);
    expect(verdict(a, 'D2', 'measles').verdict).toBe('does_not_count');
    expect(verdict(a, 'D2', 'measles').reasons[0]!.ruleId).toBe('MMR-INTERVAL');
    expect(plan(a, 'measles')).toMatchObject({ status: 'due', validDoses: 1, nextDoseEarliest: AS_OF });
  });

  it('needs review when the readings disagree, naming the date as the cause', () => {
    const a = run([dose('D1', '2025-05-03', MMR), dose('D2', ['2025-05-07', '2025-07-05'], MMR)]);
    expect(verdict(a, 'D2', 'measles')).toMatchObject({ verdict: 'needs_review', splitBy: ['date:D2'] });
    expect(plan(a, 'measles').status).toBe('needs_review');
  });

  it('resolves once the nurse confirms one reading', () => {
    const a = run([dose('D1', '2025-05-03', MMR), dose('D2', '2025-07-05', MMR)]);
    expect(verdict(a, 'D2', 'measles').verdict).toBe('counts');
    expect(plan(a, 'measles').status).toBe('complete');
  });

  it('does not ask when both readings give the same answer', () => {
    const a = run([dose('D1', '2025-02-12', MMR), dose('D2', ['2025-08-09', '2025-09-08'], MMR)]);
    expect(verdict(a, 'D2', 'measles').verdict).toBe('counts');
  });
});

describe('proposed rules only flag', () => {
  it('a 9-month measles dose needs review until the minimum age is approved', () => {
    const a = run([dose('D1', '2024-11-12', ['measles']), dose('D2', '2025-02-12', MMR)]);
    expect(verdict(a, 'D1', 'measles')).toMatchObject({ verdict: 'needs_review', splitBy: ['rule:MIN-AGE-12M'] });
    // Mumps and rubella only have one dose either way: the plan is certain.
    expect(plan(a, 'mumps')).toMatchObject({ status: 'due', validDoses: 1 });
  });

  it('a dose 26 days after the last needs review because of the proposed grace period', () => {
    const a = run([dose('D1', '2025-03-01', MMR), dose('D2', '2025-03-27', MMR)]);
    expect(verdict(a, 'D2', 'measles')).toMatchObject({ verdict: 'needs_review', splitBy: ['rule:GRACE-4D'] });
  });

  it('varicella two weeks after MMR needs review because of proposed live spacing', () => {
    const a = run([dose('D1', '2025-03-01', MMR), dose('D2', '2025-03-15', VAR)]);
    expect(verdict(a, 'D2', 'varicella')).toMatchObject({ verdict: 'needs_review', splitBy: ['rule:LIVE-SPACING-28D'] });
  });

  it('a dose under a proposed brand mapping needs review', () => {
    const a = run([dose('D1', '2025-03-01', MMR, 'Tresivac')]);
    expect(verdict(a, 'D1', 'measles')).toMatchObject({ verdict: 'needs_review', splitBy: ['mapping:D1'] });
  });
});

describe('varicella intervals by age', () => {
  it('under 13: 2 months apart does not count', () => {
    const a = run([dose('V1', '2025-03-01', VAR), dose('V2', '2025-05-01', VAR)]);
    expect(verdict(a, 'V2', 'varicella').verdict).toBe('does_not_count');
    expect(plan(a, 'varicella')).toMatchObject({ status: 'due', validDoses: 1, nextDoseEarliest: AS_OF });
  });
  it('13 and over: 5 weeks apart counts', () => {
    const a = run([dose('V1', '2026-03-01', VAR), dose('V2', '2026-04-05', VAR)], AS_OF, '2012-01-01');
    expect(verdict(a, 'V2', 'varicella').verdict).toBe('counts');
  });
});

describe('catch-up plan', () => {
  it('schedules the next dose no earlier than the minimum interval', () => {
    const a = run([dose('D1', '2026-12-01', MMR)]);
    expect(plan(a, 'measles')).toMatchObject({ status: 'due', nextDoseEarliest: '2026-12-29' });
  });
});

describe('ruleset validation', () => {
  it('rejects an approved rule with no NCIS citation', () => {
    const rs = ruleset();
    rs.rules[0] = { ...rs.rules[0]!, cite: { ref: null, note: 'x' } };
    expect(() => validateRuleset(rs)).toThrow(/approved but cites nothing/);
  });
});

describe('live spacing applies only between different live vaccines', () => {
  it('MMRV 3 weeks after MMR needs review; MMR 3 weeks after MMR is simply too soon', () => {
    const a = run([dose('D1', '2025-03-01', MMR), dose('D2', '2025-03-22', MMRV)]);
    expect(verdict(a, 'D2', 'varicella').splitBy).toEqual(['rule:LIVE-SPACING-28D']);
    const b = run([dose('D1', '2025-03-01', MMR), dose('D2', '2025-03-22', MMR)]);
    expect(verdict(b, 'D2', 'measles').verdict).toBe('does_not_count');
  });
});
