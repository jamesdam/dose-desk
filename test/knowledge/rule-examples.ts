import type { RuleId } from '../../src/knowledge/rules.ts';
import type { IsoDate, PrecedentRef, Ref, Vaccine } from '../../src/types.ts';

type Dose = { readonly vaccine: Vaccine; readonly date: IsoDate; readonly givenForTravel?: true };
type DoseStatus = 'counts' | 'does_not_count';

/** A child's history. A past-dose case judges its last dose; a plan case plans on its visit date. */
type History = { readonly dob: IsoDate; readonly doses: readonly Dose[] };
type Pair<Case> = { readonly cites: Ref | PrecedentRef; readonly cases: readonly [Case, Case] };

type PastDosePair = { readonly kind: 'past dose' } & Pair<History & { readonly status: DoseStatus }>;
type DueDatePair = { readonly kind: 'due date' } & Pair<History & { readonly visit: IsoDate; readonly earliestDue: IsoDate }>;

/** The dose a plan case proposes to give on its visit date. */
type Planned = { readonly vaccine: Vaccine; readonly dose: 1 | 2 };
/** R5: whether the plan may offer MMRV for the planned dose. */
type ProductChoicePair = { readonly kind: 'product choice' } & Pair<
  History & { readonly visit: IsoDate; readonly planned: Planned; readonly mmrvAllowed: boolean }
>;
/** R6: whether the planned dose needs clinical advice and consent first. */
type ConsentFlagPair = { readonly kind: 'consent flag' } & Pair<
  History & { readonly visit: IsoDate; readonly planned: Planned; readonly consentFlag: boolean }
>;

/** What a proposed rule would decide if it were in force; as proposed, the side where it differs is needs_review (ADR 0006). */
type ProposedPair = { readonly kind: 'past dose' } & Pair<History & { readonly ifInForce: DoseStatus }>;

/** Each rule's pair carries only the outcome that rule decides; a rule missing here doesn't compile. */
type PairKinds = {
  readonly R1: DueDatePair;
  readonly R2: PastDosePair;
  readonly R3: DueDatePair;
  readonly R4: PastDosePair;
  readonly R5: ProductChoicePair;
  readonly R6: ConsentFlagPair;
  readonly R7: PastDosePair;
  readonly P1: ProposedPair;
  readonly P2: ProposedPair;
  readonly P3: ProposedPair;
  readonly P4: ProposedPair;
  readonly P5: ProposedPair;
};

export type RuleExamples = { readonly [K in RuleId]: PairKinds[K] };

export type BoundaryPair = RuleExamples[RuleId];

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
    kind: 'product choice',
    cites: 'Q9',
    cases: [
      {
        dob: '2012-06-15',
        doses: [
          { vaccine: 'MMR', date: '2013-06-20' },
          { vaccine: 'VAR', date: '2013-06-20' },
        ],
        visit: '2025-06-14',
        planned: { vaccine: 'MMRV', dose: 2 },
        mmrvAllowed: true,
      },
      {
        dob: '2012-06-15',
        doses: [
          { vaccine: 'MMR', date: '2013-06-20' },
          { vaccine: 'VAR', date: '2013-06-20' },
        ],
        visit: '2025-06-15',
        planned: { vaccine: 'MMRV', dose: 2 },
        mmrvAllowed: false,
      },
    ],
  },
  R6: {
    kind: 'consent flag',
    cites: 'Q10',
    cases: [
      { dob: '2021-03-10', doses: [], visit: '2025-03-09', planned: { vaccine: 'MMRV', dose: 1 }, consentFlag: true },
      { dob: '2021-03-10', doses: [], visit: '2025-03-10', planned: { vaccine: 'MMRV', dose: 1 }, consentFlag: false },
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
  P5: {
    kind: 'past dose',
    cites: 'F6',
    cases: [
      {
        dob: '2023-06-15',
        doses: [
          { vaccine: 'MMR', date: '2025-03-01' },
          { vaccine: 'MMR', date: '2025-03-22' },
          { vaccine: 'MMR', date: '2025-04-18' },
        ],
        ifInForce: 'does_not_count',
      },
      {
        dob: '2023-06-15',
        doses: [
          { vaccine: 'MMR', date: '2025-03-01' },
          { vaccine: 'MMR', date: '2025-03-22' },
          { vaccine: 'MMR', date: '2025-04-19' },
        ],
        ifInForce: 'counts',
      },
    ],
  },
} as const satisfies RuleExamples;
