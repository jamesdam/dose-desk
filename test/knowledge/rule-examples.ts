import type { RULES, RuleId } from '../../src/knowledge/rules.ts';
import type { IsoDate, PrecedentRef, Ref, Vaccine } from '../../src/types.ts';

type Dose = { readonly vaccine: Vaccine; readonly date: IsoDate; readonly givenForTravel?: true };
type DoseStatus = 'counts' | 'does_not_count';

/** A child's history. A past-dose case judges its last dose; a plan case plans on its visit date. */
type History = { readonly dob: IsoDate; readonly doses: readonly Dose[] };
type Pair<Case> = { readonly cites: Ref | PrecedentRef; readonly cases: readonly [Case, Case] };

type ApprovedPair =
  | ({ readonly kind: 'past dose' } & Pair<History & { readonly status: DoseStatus }>)
  | ({ readonly kind: 'due date' } & Pair<History & { readonly visit: IsoDate; readonly earliestDue: IsoDate }>)
  | ({ readonly kind: 'flag' } & Pair<History & { readonly visit: IsoDate; readonly flag: boolean }>);

/** What a proposed rule would decide if it were in force; as proposed, the side where it differs is needs_review (ADR 0006). */
type ProposedPair = { readonly kind: 'past dose' } & Pair<History & { readonly ifInForce: DoseStatus }>;

export type BoundaryPair = ApprovedPair | ProposedPair;

/**
 * One pair per rule, one day either side of its threshold, for S2b's engine to pass. Dates stay away from month-ends,
 * whose arithmetic S2b settles. An approved pair states its rule's verdict judged alone: with a proposed rule in play
 * (R2's 27 days falls inside P2's grace), the engine's answer is needs_review, which S2b tests as its own case.
 */
export const RULE_EXAMPLES = {
  R1: {
    kind: 'due date',
    cites: 'Q4',
    cases: [
      { dob: '2024-03-10', doses: [], visit: '2025-01-15', earliestDue: '2025-03-10' },
      { dob: '2024-03-11', doses: [], visit: '2025-01-15', earliestDue: '2025-03-11' },
    ],
  },
  R2: {
    kind: 'past dose',
    cites: 'Q5',
    cases: [
      {
        dob: '2023-06-15',
        doses: [
          { vaccine: 'MMR', date: '2025-02-11' },
          { vaccine: 'MMR', date: '2025-03-10' },
        ],
        status: 'does_not_count',
      },
      {
        dob: '2023-06-15',
        doses: [
          { vaccine: 'MMR', date: '2025-02-11' },
          { vaccine: 'MMR', date: '2025-03-11' },
        ],
        status: 'counts',
      },
    ],
  },
  R3: {
    kind: 'due date',
    cites: 'Q6',
    cases: [
      { dob: '2020-05-10', doses: [{ vaccine: 'VAR', date: '2025-02-11' }], visit: '2025-03-20', earliestDue: '2025-05-11' },
      { dob: '2020-05-10', doses: [{ vaccine: 'VAR', date: '2025-02-12' }], visit: '2025-03-20', earliestDue: '2025-05-12' },
    ],
  },
  R4: {
    kind: 'past dose',
    cites: 'Q7',
    cases: [
      {
        dob: '2010-01-15',
        doses: [
          { vaccine: 'VAR', date: '2025-02-11' },
          { vaccine: 'VAR', date: '2025-03-10' },
        ],
        status: 'does_not_count',
      },
      {
        dob: '2010-01-15',
        doses: [
          { vaccine: 'VAR', date: '2025-02-11' },
          { vaccine: 'VAR', date: '2025-03-11' },
        ],
        status: 'counts',
      },
    ],
  },
  R5: {
    kind: 'flag',
    cites: 'Q9',
    cases: [
      { dob: '2012-06-15', doses: [], visit: '2025-06-14', flag: false },
      { dob: '2012-06-15', doses: [], visit: '2025-06-15', flag: true },
    ],
  },
  R6: {
    kind: 'flag',
    cites: 'Q10',
    cases: [
      { dob: '2021-03-10', doses: [], visit: '2025-03-09', flag: true },
      { dob: '2021-03-10', doses: [], visit: '2025-03-10', flag: false },
    ],
  },
  R7: {
    kind: 'past dose',
    cites: 'Q11',
    cases: [
      { dob: '2024-03-10', doses: [{ vaccine: 'MMR', date: '2025-03-09', givenForTravel: true }], status: 'does_not_count' },
      { dob: '2024-03-10', doses: [{ vaccine: 'MMR', date: '2025-03-10', givenForTravel: true }], status: 'counts' },
    ],
  },
  P1: {
    kind: 'past dose',
    cites: 'F1',
    cases: [
      {
        dob: '2023-01-15',
        doses: [
          { vaccine: 'MMR', date: '2025-02-11' },
          { vaccine: 'VAR', date: '2025-03-10' },
        ],
        ifInForce: 'does_not_count',
      },
      {
        dob: '2023-01-15',
        doses: [
          { vaccine: 'MMR', date: '2025-02-11' },
          { vaccine: 'VAR', date: '2025-03-11' },
        ],
        ifInForce: 'counts',
      },
    ],
  },
  P2: {
    kind: 'past dose',
    cites: 'F2',
    cases: [
      {
        dob: '2023-06-15',
        doses: [
          { vaccine: 'MMR', date: '2025-02-11' },
          { vaccine: 'MMR', date: '2025-03-06' },
        ],
        ifInForce: 'does_not_count',
      },
      {
        dob: '2023-06-15',
        doses: [
          { vaccine: 'MMR', date: '2025-02-11' },
          { vaccine: 'MMR', date: '2025-03-07' },
        ],
        ifInForce: 'counts',
      },
    ],
  },
  P3: {
    kind: 'past dose',
    cites: 'F3',
    cases: [
      { dob: '2024-03-10', doses: [{ vaccine: 'MMR', date: '2025-03-09' }], ifInForce: 'does_not_count' },
      { dob: '2024-03-10', doses: [{ vaccine: 'MMR', date: '2025-03-10' }], ifInForce: 'counts' },
    ],
  },
  P4: {
    kind: 'past dose',
    cites: 'F4',
    cases: [
      {
        dob: '2020-05-10',
        doses: [
          { vaccine: 'VAR', date: '2025-02-11' },
          { vaccine: 'VAR', date: '2025-03-10' },
        ],
        ifInForce: 'does_not_count',
      },
      {
        dob: '2020-05-10',
        doses: [
          { vaccine: 'VAR', date: '2025-02-11' },
          { vaccine: 'VAR', date: '2025-03-11' },
        ],
        ifInForce: 'counts',
      },
    ],
  },
} as const satisfies { readonly [K in RuleId]: (typeof RULES)[K] extends { readonly status: 'proposed' } ? ProposedPair : ApprovedPair };
