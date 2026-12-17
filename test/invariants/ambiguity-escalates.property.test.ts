import fc from 'fast-check';
import { expect, test } from 'vitest';
import { assess } from '../../src/decide/assess.ts';
import type { Assessment, Entry, IsoDate, LineId } from '../../src/types.ts';
import { APPROVALS, CHILD, history, pinnedContents, PROPERTY_TIMEOUT_MS, withUnsupported } from './histories.ts';
import { CURRENT } from '../knowledge/current.ts';

const statuses = (assessment: Assessment) =>
  assessment.kind === 'assessed' ? new Map(assessment.verdicts.map((verdict) => [`${verdict.line} ${verdict.antigen}`, verdict.status])) : assessment;
const unstamped = <T extends { entries: readonly Entry[] }>(history: T): T => ({
  ...history,
  entries: history.entries.map((entry) => {
    const copy = { ...entry };
    delete copy.recorder;
    return copy;
  }),
});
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
        // No input settles a link in this slice (spec 008, decision 2), so a pair still holds its verdicts there, split by
        // link dimensions only; a history with no pair has nothing left to split (QUESTIONS.md, data quality).
        if (final.kind === 'assessed')
          for (const verdict of final.verdicts) expect('splitBy' in verdict ? verdict.splitBy.filter((id) => !id.startsWith('link:')) : []).toEqual([]);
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
      // Unstamped throughout: a stamp on either line pairs an unsupported entry with a read one only once its content is
      // pinned, which is out of scope in spec 008 (QUESTIONS.md, data quality: an unsupported entry's stamp).
      fc.property(withUnsupported.map(unstamped), ({ entries, travel, line }) => {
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
