import fc from 'fast-check';
import { addPeriod } from '../../src/decide/calendar.ts';
import { POLICIES } from '../../src/knowledge/policies.ts';
import { ALIASES, PRODUCTS } from '../../src/knowledge/products.ts';
import { RULES } from '../../src/knowledge/rules.ts';
import type { ApprovalRecord, Child, Entry, IsoDate } from '../../src/types.ts';

// A property runs a hundred histories, each through hundreds of worlds: CPU-bound, so a busy machine can take several
// times the 5 s default. The timeout only stops a hung run; it never changes what the property asserts.
export const PROPERTY_TIMEOUT_MS = 60_000;

/** MMR and varicella histories for the invariant properties. */
export const CHILD: Child = { dob: '2020-01-15', visit: '2034-12-31' };

// Histories near every threshold the rules use: first doses within 5 days of 6 months, 12 months and 13 years; gaps of
// 0 (same day), near P2's 24 days and the 28 days of R2, R4, P1 and P4, near R3's 3 months, or long; up to 3 ambiguous
// dates; any travel input; each dose MMR or varicella.
const firstDose = fc
  .tuple(fc.constantFrom<[number, 'months' | 'years']>([6, 'months'], [12, 'months'], [13, 'years'], [2, 'years']), fc.integer({ min: -5, max: 5 }))
  .map(([[amount, unit], days]) => addPeriod(addPeriod(CHILD.dob, amount, unit), days, 'days'));
const gap = fc.oneof(fc.constant(0), fc.integer({ min: 19, max: 33 }), fc.integer({ min: 88, max: 94 }), fc.constant(120));
const otherReading = fc.option(
  fc.integer({ min: -40, max: 40 }).filter((days) => days !== 0),
  { nil: undefined, freq: 2 },
);

// A clinic stamp on some lines, so a same-product dose under 28 days from one with another recorder is a conflict pair
// and the properties walk its link worlds too (spec 008 task 15).
const recorder = fc.option(fc.constantFrom('North Clinic', 'South Clinic'), { nil: undefined, freq: 2 });

const PRIORIX = { product: PRODUCTS.Priorix.key, alias: ALIASES['alias:Priorix'].key, antigens: PRODUCTS.Priorix.antigens };
const VARIVAX = { product: PRODUCTS.VARIVAX.key, alias: ALIASES['alias:Varivax'].key, antigens: PRODUCTS.VARIVAX.antigens };

export const history = fc
  .tuple(
    firstDose,
    fc.array(fc.tuple(gap, otherReading), { minLength: 0, maxLength: 3 }),
    otherReading,
    fc.array(fc.boolean(), { minLength: 4, maxLength: 4 }),
    fc.array(fc.boolean(), { minLength: 4, maxLength: 4 }),
    fc.array(recorder, { minLength: 4, maxLength: 4 }),
  )
  .map(([first, later, firstOther, travel, varicella, recorders]) => {
    const dated = [{ date: first, other: firstOther }];
    for (const [days, other] of later) dated.push({ date: addPeriod(dated.at(-1)!.date, days, 'days'), other });
    const ambiguousLeft = { count: 0 };
    const entries = dated.map(({ date, other }, index): Entry => {
      const second = other !== undefined && ambiguousLeft.count++ < 3 ? addPeriod(date, other, 'days') : undefined;
      return {
        line: `S1-L${index + 1}`,
        ...(varicella[index] ? VARIVAX : PRIORIX),
        readings: second === undefined ? [date] : ([date, second].sort() as [IsoDate, IsoDate]),
        ...(recorders[index] !== undefined && { recorder: recorders[index] }),
      };
    });
    return { entries, travel: entries.filter((_, index) => travel[index]).map((entry) => entry.line) };
  });

/**
 * A history with one entry unsupported (spec 003 check 6), unmapped or awaiting alias:MMR-II's approval: at least two
 * entries and at most one ambiguous date, so each case stays small while the product dimension multiplies its worlds by three.
 */
export const withUnsupported = fc
  .tuple(history, fc.nat(), fc.boolean())
  .filter(([{ entries }]) => entries.length > 1 && entries.filter((entry) => entry.readings.length > 1).length <= 1)
  .map(([{ entries, travel }, pick, awaiting]) => {
    const line = entries[pick % entries.length]!.line;
    return {
      entries: entries.map((entry): Entry =>
        entry.line === line
          ? {
              line,
              readings: entry.readings,
              status: 'unsupported',
              policy: POLICIES['unknown-product'].key,
              ...(awaiting && { awaitingApproval: ALIASES['alias:MMR-II'].key }),
              // Unstamped: the detector pairs an unsupported entry only once its alias is approved, so a stamped one could
              // become a conflict when pinned to a content (QUESTIONS.md, data quality: an unsupported entry's stamp).
            }
          : entry,
      ),
      travel,
      line,
    };
  });

/** The unsupported entry pinned to each content its product dimension reads: an MMR dose, a varicella dose, or none. */
export const pinnedContents = (entries: readonly Entry[], line: Entry['line']): Entry[][] =>
  [PRIORIX, VARIVAX, undefined].map((content) =>
    entries.flatMap((entry): Entry[] =>
      entry.line !== line
        ? [entry]
        : content
          ? [{ line, ...content, readings: entry.readings, ...(entry.recorder !== undefined && { recorder: entry.recorder }) }]
          : [],
    ),
  );

/** One valid approval per proposed item, P1 to P5 and alias:MMR-II, in the knowledge base's order. */
export const APPROVALS: readonly ApprovalRecord[] = [RULES.P1, RULES.P2, RULES.P3, RULES.P4, RULES.P5, ALIASES['alias:MMR-II']].map(({ key }) => ({
  item: key,
  role: 'medical lead',
  basis: 'Synthetic sign-off for the invariant properties',
  date: '2026-12-17',
  simulated: true,
}));
