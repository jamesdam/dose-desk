import fc from 'fast-check';
import { expect, test } from 'vitest';
import { assess } from '../../src/decide/assess.ts';
import type { Assessment, Entry, IsoDate, LineId } from '../../src/types.ts';
import { APPROVALS, CHILD, history, pinnedContents, PROPERTY_TIMEOUT_MS, withUnsupported } from './histories.ts';
import { CURRENT } from '../knowledge/current.ts';

const statuses = (assessment: Assessment) =>
  assessment.kind === 'assessed' ? new Map(assessment.verdicts.map((verdict) => [`${verdict.line} ${verdict.antigen}`, verdict.status])) : assessment;
const pinned = (entries: readonly Entry[], line: LineId, reading: IsoDate) =>
  entries.map((entry): Entry => (entry.line === line ? { ...entry, readings: [reading] } : entry));

// Invariant 3: never guess. A settled verdict holds whichever reading of an ambiguous date is true; a split verdict
// names what splits it; and once every date is pinned and every proposed item approved, nothing splits anything.
test(
  'settled verdicts hold under every pinned reading, and only split verdicts name a split',
  () => {
    fc.assert(
      fc.property(history, ({ entries, travel }) => {
        const assessment = assess(entries, CHILD, travel, [], CURRENT);
        expect(assessment.kind).toBe('assessed');
        if (assessment.kind !== 'assessed') return;
        for (const verdict of assessment.verdicts) expect(verdict.status === 'needs_review').toBe('splitBy' in verdict && verdict.splitBy.length > 0);

        const settled = assessment.verdicts.filter((verdict) => verdict.status !== 'needs_review');
        for (const entry of entries.filter((candidate) => candidate.readings.length > 1))
          for (const reading of entry.readings) {
            const after = statuses(assess(pinned(entries, entry.line, reading), CHILD, travel, [], CURRENT));
            for (const verdict of settled) expect(after instanceof Map && after.get(`${verdict.line} ${verdict.antigen}`)).toBe(verdict.status);
          }

        const allPinned = entries.map((entry): Entry => ({ ...entry, readings: [entry.readings[0]] }));
        const final = assess(allPinned, CHILD, travel, [], { ...CURRENT, approvals: APPROVALS });
        expect(final.kind).toBe('assessed');
        if (final.kind === 'assessed') for (const verdict of final.verdicts) expect(verdict.status).not.toBe('needs_review');
      }),
    );
  },
  PROPERTY_TIMEOUT_MS,
);

// Invariant 3 over an unsupported entry: a settled verdict holds whatever the entry turns out to hold.
test(
  'settled verdicts hold when an unsupported entry is pinned to each content',
  () => {
    fc.assert(
      fc.property(withUnsupported, ({ entries, travel, line }) => {
        const assessment = assess(entries, CHILD, travel, [], CURRENT);
        expect(assessment.kind).toBe('assessed');
        if (assessment.kind !== 'assessed') return;
        for (const verdict of assessment.verdicts) expect(verdict.status === 'needs_review').toBe('splitBy' in verdict && verdict.splitBy.length > 0);
        const settled = assessment.verdicts.filter((verdict) => verdict.status !== 'needs_review');
        for (const pinned of pinnedContents(entries, line)) {
          const after = statuses(
            assess(
              pinned,
              CHILD,
              travel.filter((used) => pinned.some((entry) => entry.line === used)),
              [],
              CURRENT,
            ),
          );
          for (const verdict of settled) expect(after instanceof Map && after.get(`${verdict.line} ${verdict.antigen}`)).toBe(verdict.status);
        }
      }),
    );
  },
  PROPERTY_TIMEOUT_MS,
);
