import fc from 'fast-check';
import { expect, test } from 'vitest';
import { assess } from '../../src/decide/assess.ts';
import { possibleSameDose } from '../../src/decide/links.ts';
import { PRODUCTS, ALIASES } from '../../src/knowledge/products.ts';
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
/**
 * The splits left once every date is pinned and every item approved, other than the link of a pair the pinned entries
 * actually make a conflict: no input settles a link in this slice (spec 008 decision 5), and nothing else may remain.
 */
const unsettled = (assessment: Assessment & { kind: 'assessed' }) => {
  const live = new Set(possibleSameDose(assessment.entries).conflicts.map(([a, b]) => `link:${a}~${b}`));
  return assessment.verdicts.flatMap((verdict) => ('splitBy' in verdict ? verdict.splitBy.filter((id) => !live.has(id)) : []));
};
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
        if (final.kind === 'assessed') expect(unsettled(final)).toEqual([]);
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

// Code review of PR C, finding 3: once pinned to 3 April the pair is no conflict, so a link left between its lines is
// stale and must be reported, as is any split but a live link.
test('after pinning, a stale link between lines that are no conflict is reported as unsettled', () => {
  const PRIORIX = { product: PRODUCTS.Priorix.key, alias: ALIASES['alias:Priorix'].key, antigens: PRODUCTS.Priorix.antigens };
  const entries: Entry[] = [
    { line: 'S1-L1', ...PRIORIX, readings: ['2025-02-11'] },
    { line: 'S1-L2', ...PRIORIX, readings: ['2025-04-03'], recorder: 'South Clinic' },
  ];
  const final = assess(entries, CHILD, [], [], { ...CURRENT, approvals: APPROVALS });
  if (final.kind !== 'assessed') throw new Error(final.reason);
  expect(unsettled(final)).toEqual([]);
  const [first, ...rest] = final.verdicts;
  const stale = {
    ...final,
    verdicts: [{ ...first!, status: 'needs_review', splitBy: ['link:S1-L1~S1-L2'], alternatives: [] } as const, ...rest],
  };
  expect(unsettled(stale)).toEqual(['link:S1-L1~S1-L2']);
});
