import { expect, test } from 'vitest';
import { assess } from '../../src/decide/assess.ts';
import { ALIASES, PRODUCTS } from '../../src/knowledge/products.ts';
import { RULES } from '../../src/knowledge/rules.ts';
import type { Entry, LineId } from '../../src/types.ts';
import { CURRENT } from '../knowledge/current.ts';
import { CASES } from './cases.ts';

const READ = {
  'M-M-R II': { product: PRODUCTS['M-M-R II'].key, alias: ALIASES['alias:M-M-R II'].key, antigens: PRODUCTS['M-M-R II'].antigens },
  VARIVAX: { product: PRODUCTS.VARIVAX.key, alias: ALIASES['alias:Varivax'].key, antigens: PRODUCTS.VARIVAX.antigens },
} as const;
const CDC_STATUS = { Valid: 'counts', 'Not Valid': 'does_not_count' } as const;

// Spec 003 check 12: each CDSi case gives CDC's result, or the labelled Singapore deviation, which names its rule or decision.
test.each(CASES)('CDSi $cdc.CDC_Test_ID: $cdc.Test_Case_Name', ({ cdc, singapore }) => {
  const entries = cdc.doses.map((dose, index): Entry => ({ line: `S1-L${index + 1}`, ...READ[dose.Vaccine_Name], readings: [dose.Date_Administered] }));
  const assessment = assess(entries, { dob: cdc.DOB, visit: cdc.Assessment_Date }, [], [], CURRENT);
  if (assessment.kind !== 'assessed') throw new Error(`expected an assessment, got ${assessment.reason}`);
  const statusOf = (line: LineId) => [...new Set(assessment.verdicts.filter((verdict) => verdict.line === line).map(({ status }) => status))];

  cdc.doses.forEach((dose, index) => {
    const line: LineId = `S1-L${index + 1}`;
    const expected = singapore.statuses[index]!;
    expect(statusOf(line)).toEqual([expected]);
    // Every dose is compared with CDC's result: only a proposed rule's review may differ from it, never a definite status.
    if (expected === 'needs_review') expect(singapore.deviation?.names).toMatch(/^P[1-4]$/);
    else expect(expected).toBe(CDC_STATUS[dose.Evaluation_Status]);
  });

  const { deviation } = singapore;
  if (deviation !== undefined && deviation.names !== 'decision 5') {
    // A proposed rule's deviation is the review it causes: every verdict that differs from CDC's is split by that rule.
    const reviewed = assessment.verdicts.filter((verdict) => verdict.status === 'needs_review');
    expect(reviewed.length).toBeGreaterThan(0);
    // Exactly that rule: another dimension in the split would be a cause the label doesn't name.
    for (const verdict of reviewed) expect('splitBy' in verdict && verdict.splitBy).toEqual([`rule:${deviation.names}`]);
  }
  if (singapore.plan !== undefined) {
    const plan = assessment.plan.find(({ antigen }) => antigen === 'measles');
    expect(plan).toMatchObject({ status: 'due', earliest: singapore.plan.earliest });
    const flags = plan?.status === 'due' ? plan.flags : [];
    // Decision 5: a dose 2 planned before 15 months, earlier than CDC's 13-month age, is flagged with R1. (R6's MMRV
    // consent flag is product choice, which the CDSi cases don't test.)
    expect(flags.some(({ id }) => id === RULES.R1.key.id)).toBe(deviation?.names === 'decision 5');
    if (deviation === undefined) expect(singapore.plan.earliest).toBe(cdc.Earliest_Date);
  }
});
