import type { AliasId } from '../src/knowledge/products.ts';
import type { RuleId } from '../src/knowledge/rules.ts';
import type { IsoDate } from '../src/types.ts';

/**
 * A dose's ideal outcome for each antigen its product holds, written by hand from the rules table (decision 1). A settled
 * status cites the approved rules that decide it; needs_review names the proposed rule the dose turns on.
 */
export type DoseLabel = { readonly status: 'counts' | 'does_not_count' | 'extraneous' | 'needs_review'; readonly rules: readonly RuleId[] };
/** The next dose's ideal status for each antigen of a vaccine: plan dates are not labelled, since deriving them applies the rules. */
export type PlanLabel = ({ readonly status: 'due'; readonly dose: 1 | 2 } | { readonly status: 'complete' | 'needs_review' }) & {
  readonly rules: readonly RuleId[];
};

/**
 * A dose an injection may change (spec 007 check 5). Its effect on the whole case is stated with its kind in inject.ts,
 * and a slot sits only where that effect holds, as the comment beside each slot says.
 */
export type Slot =
  { readonly kind: 'unknown-alias' | 'duplicate'; readonly dose: number } | { readonly kind: 'conflict'; readonly dose: number; readonly days: number };

/** A history in whole days from birth, so placing it at a visit needs no month arithmetic (spec 007, Plan). */
export type Template = {
  readonly id: string;
  readonly visitAge: number;
  readonly doses: readonly { readonly alias: AliasId; readonly age: number; readonly label: DoseLabel }[];
  readonly slots?: readonly Slot[];
  /** MMR's plan holds for measles, mumps and rubella alike, since every product here gives all three together. */
  readonly plans: { readonly mmr: PlanLabel; readonly varicella: PlanLabel };
};

// Ages and gaps stay 7 days clear of every threshold (templates.test.ts), so no label rests on a boundary or on P2.
const counts = (...rules: RuleId[]): DoseLabel => ({ status: 'counts', rules });
const MMR_DUE_1: PlanLabel = { status: 'due', dose: 1, rules: ['R1'] };
const MMR_DUE_2: PlanLabel = { status: 'due', dose: 2, rules: ['R2'] };
const MMR_COMPLETE: PlanLabel = { status: 'complete', rules: ['R2'] };
const VAR_DUE_1: PlanLabel = { status: 'due', dose: 1, rules: ['R1'] };
const VAR_DUE_2: PlanLabel = { status: 'due', dose: 2, rules: ['R3'] };
const VAR_COMPLETE: PlanLabel = { status: 'complete', rules: ['R3'] };

export const TEMPLATES: readonly Template[] = [
  {
    id: 'mmr-dose-1',
    visitAge: 430,
    doses: [{ alias: 'alias:Priorix', age: 400, label: counts('R2') }],
    plans: { mmr: MMR_DUE_2, varicella: VAR_DUE_1 },
    // Unknown, the only dose could be MMR (MMR due 2, else 1) or varicella (varicella due 2, else 1): every plan is open.
    // Each duplicate slot copies MMR dose 1: read as a second dose, 0 days after, R2 can't count it, so nothing else changes.
    // A conflicting record 14 days later is at 414 days, still clear of every threshold.
    slots: [
      { kind: 'unknown-alias', dose: 0 },
      { kind: 'duplicate', dose: 0 },
      { kind: 'conflict', dose: 0, days: 14 },
    ],
  },
  {
    id: 'mmr-and-varicella-same-day',
    visitAge: 520,
    doses: [
      { alias: 'alias:Priorix', age: 380, label: counts('R2') },
      { alias: 'alias:Varivax', age: 380, label: counts('R3') },
    ],
    plans: { mmr: MMR_DUE_2, varicella: VAR_DUE_2 },
  },
  {
    id: 'mmr-complete',
    visitAge: 700,
    doses: [
      { alias: 'alias:Priorix', age: 380, label: counts('R2') },
      { alias: 'alias:Varivax', age: 380, label: counts('R3') },
      // 140 days after dose 1, past R2's 4 weeks; 140 days after the varicella dose, so P1 doesn't apply.
      { alias: 'alias:M-M-R II', age: 520, label: counts('R2') },
    ],
    plans: { mmr: MMR_COMPLETE, varicella: VAR_DUE_2 },
    // Unknown, the last dose could complete MMR (140 days after dose 1) or varicella (140 days, 3 months or more under
    // 13), or neither: every plan is open.
    slots: [
      { kind: 'unknown-alias', dose: 2 },
      { kind: 'duplicate', dose: 0 },
    ],
  },
  {
    id: 'both-complete',
    visitAge: 800,
    doses: [
      { alias: 'alias:Priorix', age: 380, label: counts('R2') },
      { alias: 'alias:Varivax', age: 380, label: counts('R3') },
      { alias: 'alias:M-M-R II', age: 520, label: counts('R2') },
      // Under 13 and 140 days after dose 1: 3 months or more, so R3 counts it.
      { alias: 'alias:Varivax', age: 520, label: counts('R3') },
    ],
    plans: { mmr: MMR_COMPLETE, varicella: VAR_COMPLETE },
  },
  {
    id: 'separate-days-complete',
    visitAge: 700,
    doses: [
      { alias: 'alias:Priorix', age: 380, label: counts('R2') },
      // 40 days after the MMR dose: past P1's 28 days, so the proposed rule changes nothing.
      { alias: 'alias:Varivax', age: 420, label: counts('R3') },
      { alias: 'alias:M-M-R II', age: 560, label: counts('R2') },
      { alias: 'alias:Varivax', age: 560, label: counts('R3') },
    ],
    plans: { mmr: MMR_COMPLETE, varicella: VAR_COMPLETE },
  },
  {
    id: 'mmr-gap-too-short',
    visitAge: 600,
    doses: [
      { alias: 'alias:Priorix', age: 400, label: counts('R2') },
      // 15 days after dose 1: under R2's 4 weeks, and outside P2's 4-day grace, so it doesn't count in any world.
      { alias: 'alias:M-M-R II', age: 415, label: { status: 'does_not_count', rules: ['R2'] } },
    ],
    plans: { mmr: MMR_DUE_2, varicella: VAR_DUE_1 },
  },
  {
    id: 'mmr-third-dose',
    visitAge: 800,
    doses: [
      { alias: 'alias:Priorix', age: 380, label: counts('R2') },
      { alias: 'alias:M-M-R II', age: 500, label: counts('R2') },
      // After R2's two doses completed the series (ADR 0003).
      { alias: 'alias:Priorix', age: 700, label: { status: 'extraneous', rules: ['R2'] } },
    ],
    plans: { mmr: MMR_COMPLETE, varicella: VAR_DUE_1 },
    slots: [{ kind: 'duplicate', dose: 0 }],
  },
  {
    id: 'mmr-before-12-months',
    visitAge: 520,
    doses: [
      // At 300 days, with no travel recorded for R7: only the proposed P3 judges a dose under 12 months.
      { alias: 'alias:Priorix', age: 300, label: { status: 'needs_review', rules: ['P3'] } },
      // At 420 days and 120 days after the early dose: it counts as dose 1 or dose 2, from either baseline P5 picks.
      { alias: 'alias:M-M-R II', age: 420, label: counts('R2') },
    ],
    plans: { mmr: { status: 'needs_review', rules: ['P3'] }, varicella: VAR_DUE_1 },
  },
  {
    id: 'varicella-gap-under-3-months',
    visitAge: 600,
    doses: [
      { alias: 'alias:Priorix', age: 380, label: counts('R2') },
      { alias: 'alias:Varivax', age: 380, label: counts('R3') },
      // Under 13, 60 days after dose 1: past 4 weeks but under 3 months, the gap only the proposed P4 judges.
      { alias: 'alias:Varivax', age: 440, label: { status: 'needs_review', rules: ['P4'] } },
    ],
    plans: { mmr: MMR_DUE_2, varicella: { status: 'needs_review', rules: ['P4'] } },
  },
  {
    id: 'mmr-soon-after-varicella',
    visitAge: 500,
    doses: [
      { alias: 'alias:Varivax', age: 380, label: counts('R3') },
      // 15 days after a different live vaccine on another day: the later dose turns on the proposed P1.
      { alias: 'alias:Priorix', age: 395, label: { status: 'needs_review', rules: ['P1'] } },
    ],
    plans: { mmr: { status: 'needs_review', rules: ['P1'] }, varicella: VAR_DUE_2 },
  },
  {
    id: 'varicella-dose-1-at-4-years',
    visitAge: 1550,
    doses: [{ alias: 'alias:Varivax', age: 1500, label: counts('R3') }],
    plans: { mmr: MMR_DUE_1, varicella: VAR_DUE_2 },
    // Unknown, the only dose could be varicella (due 2, else 1) or MMR (due 2, else 1): every plan is open.
    slots: [
      { kind: 'unknown-alias', dose: 0 },
      { kind: 'conflict', dose: 0, days: 14 },
    ],
  },
  {
    id: 'teen-catch-up',
    visitAge: 5300,
    doses: [
      { alias: 'alias:Priorix', age: 4900, label: counts('R2') },
      { alias: 'alias:Varivax', age: 4900, label: counts('R4') },
      { alias: 'alias:M-M-R II', age: 4960, label: counts('R2') },
      // From 13 years, R4's 4 weeks is the minimum; 60 days counts.
      { alias: 'alias:Varivax', age: 4960, label: counts('R4') },
    ],
    plans: { mmr: MMR_COMPLETE, varicella: { status: 'complete', rules: ['R4'] } },
    slots: [{ kind: 'duplicate', dose: 0 }],
  },
];

/**
 * A history at fixed dates, for a dose written `dd/mm/yyyy` with both parts 12 or under (task 5a). The ambiguous dose's
 * date is its true reading; `other` swaps day and month. Each reading is labelled by hand, and the line's own label is the
 * shared outcome when they agree, else needs_review with the date question (ADR 0002).
 */
export type Pinned = {
  readonly id: string;
  readonly dob: IsoDate;
  readonly visit: IsoDate;
  readonly doses: readonly { readonly alias: AliasId; readonly date: IsoDate; readonly label: DoseLabel }[];
  readonly ambiguous: {
    readonly dose: number;
    readonly other: IsoDate;
    readonly readings: readonly [DoseLabel, DoseLabel];
    readonly otherWithinChildDates: boolean;
  };
  readonly plans: { readonly mmr: PlanLabel; readonly varicella: PlanLabel };
  /**
   * The outcome of the true history alone, the ambiguous dose at its true reading: what rules on a record keyed perfectly by
   * a person should give (spec 010, decision 1). Labelled by hand from the rules table, never by the engine.
   */
  readonly clean: { readonly doses: readonly DoseLabel[]; readonly plans: { readonly mmr: PlanLabel; readonly varicella: PlanLabel } };
};

export const PINNED: readonly Pinned[] = [
  {
    // Like hard-01: dose 2 read as 8 October is 75 days after dose 1 and counts; read as 10 August it is 16 days after,
    // under R2's 4 weeks and outside P2's grace, so it doesn't count. MMR is then complete or due, so its plan is open.
    id: 'pinned-mmr-dose-2-reads-two-ways',
    dob: '2024-06-20',
    visit: '2026-11-20',
    doses: [
      { alias: 'alias:Priorix', date: '2025-07-25', label: counts('R2') },
      { alias: 'alias:M-M-R II', date: '2025-10-08', label: { status: 'needs_review', rules: ['R2'] } },
    ],
    ambiguous: {
      dose: 1,
      other: '2025-08-10',
      readings: [counts('R2'), { status: 'does_not_count', rules: ['R2'] }],
      otherWithinChildDates: true,
    },
    plans: { mmr: { status: 'needs_review', rules: ['R2'] }, varicella: VAR_DUE_1 },
    // At its true reading, 8 October, dose 2 is 75 days after dose 1: two MMR doses 4 weeks or more apart complete the
    // series (R2). No varicella dose was given, so dose 1 is due (R1).
    clean: { doses: [counts('R2'), counts('R2')], plans: { mmr: MMR_COMPLETE, varicella: VAR_DUE_1 } },
  },
  {
    // Varicella dose 2 read as 9 November is 208 days after dose 1, read as 11 September 149 days: both 3 months or more
    // under 13, so R3 counts it either way and no question is asked. Either reading is 48 days or more after the MMR dose.
    id: 'pinned-varicella-dose-2-reads-two-ways',
    dob: '2023-03-20',
    visit: '2026-11-25',
    doses: [
      { alias: 'alias:Priorix', date: '2024-04-15', label: counts('R2') },
      { alias: 'alias:Varivax', date: '2024-04-15', label: counts('R3') },
      { alias: 'alias:M-M-R II', date: '2024-07-25', label: counts('R2') },
      { alias: 'alias:Varivax', date: '2024-11-09', label: counts('R3') },
    ],
    ambiguous: { dose: 3, other: '2024-09-11', readings: [counts('R3'), counts('R3')], otherWithinChildDates: true },
    plans: { mmr: MMR_COMPLETE, varicella: VAR_COMPLETE },
    // Both readings count, so the true reading changes nothing: each dose counts and both series are complete (R2, R3).
    clean: { doses: [counts('R2'), counts('R3'), counts('R2'), counts('R3')], plans: { mmr: MMR_COMPLETE, varicella: VAR_COMPLETE } },
  },
];
