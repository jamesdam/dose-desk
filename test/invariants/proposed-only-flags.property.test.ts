import fc from 'fast-check';
import { expect, test } from 'vitest';
import { assess } from '../../src/decide/assess.ts';
import { RULES, type Rules } from '../../src/knowledge/rules.ts';
import type { Assessment } from '../../src/types.ts';
import { CURRENT } from '../knowledge/current.ts';
import { APPROVALS, CHILD, history, PROPERTY_TIMEOUT_MS, withUnsupported } from './histories.ts';

// A proposed rule's parameter moved across the thresholds the histories straddle.
const variant: fc.Arbitrary<Rules> = fc.oneof(
  fc.integer({ min: 14, max: 42 }).map((days) => ({ ...RULES, P1: { ...RULES.P1, minIntervalDays: days } })),
  fc.integer({ min: 0, max: 10 }).map((days) => ({ ...RULES, P2: { ...RULES.P2, graceDays: days } })),
  fc.integer({ min: 6, max: 15 }).map((months) => ({ ...RULES, P3: { ...RULES.P3, minAgeMonths: months } })),
  fc.integer({ min: 14, max: 42 }).map((days) => ({ ...RULES, P4: { ...RULES.P4, minIntervalDays: days } })),
);

const verdictsOf = (assessment: Assessment) => {
  if (assessment.kind !== 'assessed') throw new Error(`expected an assessment, got ${assessment.reason}`);
  return new Map(assessment.verdicts.map((verdict) => [`${verdict.line} ${verdict.antigen}`, verdict]));
};

// Invariant 6: a proposed item only flags. A verdict settled without approvals keeps its status under every subset of
// approvals. Under a changed proposed parameter it keeps its status or turns needs_review split by a proposed rule: a
// wider P2 grace can bring a 20-day gap into review, but never settles it another way, because the worlds with every
// proposed rule out of force don't read any parameter.
test(
  'a settled verdict holds under any approvals, and a proposed parameter can only flag it',
  () => {
    fc.assert(
      fc.property(fc.oneof(history, withUnsupported), fc.subarray([...APPROVALS]), variant, ({ entries, travel }, approvals, rules) => {
        const before = assess(entries, CHILD, travel, CURRENT);
        if (before.kind !== 'assessed') return;
        const approved = verdictsOf(assess(entries, CHILD, travel, { ...CURRENT, approvals }));
        const changed = verdictsOf(assess(entries, CHILD, travel, { ...CURRENT, rules }));
        for (const { line, antigen, status } of before.verdicts) {
          if (status === 'needs_review') continue;
          const key = `${line} ${antigen}`;
          expect(approved.get(key)?.status).toBe(status);
          const flagged = changed.get(key)!;
          expect(flagged.status === status || ('splitBy' in flagged && flagged.splitBy.some((id) => id.startsWith('rule:')))).toBe(true);
        }
      }),
    );
  },
  PROPERTY_TIMEOUT_MS,
);
