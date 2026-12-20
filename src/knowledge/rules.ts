import type { Antigen, Rule, Table, Vaccine } from '../types.ts';

export type RuleId = 'R1' | 'R2' | 'R3' | 'R4' | 'R5' | 'R6' | 'R7' | 'P1' | 'P2' | 'P3' | 'P4' | 'P5';

const signedOff = (basis: string) => ({ role: 'medical lead', basis, date: '2026-12-17', simulated: true }) as const;

export const R1 = {
  key: { id: 'R1', version: 1 },
  appliesTo: 'plan',
  sources: [
    { ref: 'Q1', quote: '12 months' },
    { ref: 'Q1', quote: '15 months' },
    { ref: 'Q4', quote: 'Dose 1: Separate MMR and VAR at 12 months' },
    { ref: 'Q4', quote: 'Dose 2: Combined MMRV at 15 months' },
  ],
  status: 'approved',
  approval: signedOff('NCIS routine schedule, used to plan the next dose: dose 1 separate MMR and VAR at 12 months, dose 2 MMRV at 15 months'),
  thresholdText: ['12 months', '15 months'],
  doses: [
    { ageMonths: 12, vaccines: ['MMR', 'VAR'] },
    { ageMonths: 15, vaccines: ['MMRV'] },
  ],
} as const satisfies Rule & { readonly doses: readonly { readonly ageMonths: number; readonly vaccines: readonly Vaccine[] }[] };

export const R2 = {
  key: { id: 'R2', version: 1 },
  antigens: ['measles', 'mumps', 'rubella'],
  appliesTo: 'both',
  sources: [{ ref: 'Q5', quote: '2-dose series at least 4 weeks apart' }],
  status: 'approved',
  approval: signedOff('NCIS catch-up MMR minimum interval: 4 weeks = 28 days'),
  thresholdText: ['4 weeks'],
  minIntervalDays: 28,
} as const satisfies Rule & { readonly antigens: readonly Antigen[]; readonly minIntervalDays: number };

export const R3 = {
  key: { id: 'R3', version: 2 },
  antigens: ['varicella'],
  appliesTo: 'both',
  sources: [{ ref: 'Q6', quote: 'Age <13 years • 2-dose series 3 months apart' }],
  status: 'approved',
  approval: signedOff('NCIS catch-up varicella under 13: plan dose 2 at 3 calendar months after dose 1, and a past dose 2 at 3 calendar months or more counts'),
  thresholdText: ['<13 years', '3 months'],
  belowAgeYears: 13,
  intervalMonths: 3,
  // Our reading, not the NCIS text (spec 003, decision 2): like R4's longer gap, a past gap of 3 months or more is valid.
  interpretation: 'A past dose 2 under 13 given 3 calendar months or more after dose 1 counts; a shorter gap is P4.',
} as const satisfies Rule & {
  readonly antigens: readonly Antigen[];
  readonly belowAgeYears: number;
  readonly intervalMonths: number;
  readonly interpretation: string;
};

export const R4 = {
  key: { id: 'R4', version: 1 },
  antigens: ['varicella'],
  appliesTo: 'both',
  sources: [{ ref: 'Q7', quote: 'Age 13-17 years • 2-dose series 4-8 weeks apart' }],
  status: 'approved',
  approval: signedOff('NCIS catch-up varicella at 13-17: 4-8 weeks = 28-56 days'),
  thresholdText: ['13-17 years', '4-8 weeks'],
  fromAgeYears: 13,
  toAgeYears: 17,
  minIntervalDays: 28,
  recommendedMaxIntervalDays: 56,
  // Our reading, not the NCIS text: SPEC.md R4 takes 4 weeks as the minimum, so a gap over 8 weeks still counts.
  interpretation: 'A gap longer than 8 weeks is still valid; 4 weeks is the minimum (SPEC.md, R4).',
} as const satisfies Rule & {
  readonly antigens: readonly Antigen[];
  readonly fromAgeYears: number;
  readonly toAgeYears: number;
  readonly minIntervalDays: number;
  readonly recommendedMaxIntervalDays: number;
  readonly interpretation: string;
};

export const R5 = {
  key: { id: 'R5', version: 2 },
  appliesTo: 'plan',
  sources: [
    { ref: 'Q9', quote: 'The maximum age for MMRV is 12 years. Separate MMR and/or VAR may be used as indicated for persons age 13-17 years.' },
    { ref: 'Q8', quote: 'dose 2 at any age (i.e. 15 months to 12 years)' },
  ],
  status: 'approved',
  approval: signedOff(
    'NCIS product choice: MMRV up to the day before the 13th birthday, and for dose 2 only from 15 months; separate MMR and VAR at 13-17; plans only',
  ),
  thresholdText: ['12 years', '13-17 years', '15 months'],
  mmrvMaxAgeYears: 12,
  mmrvDose2FromAgeMonths: 15,
  separateMaxAgeYears: 17,
} as const satisfies Rule & { readonly mmrvMaxAgeYears: number; readonly mmrvDose2FromAgeMonths: number; readonly separateMaxAgeYears: number };

export const R6 = {
  key: { id: 'R6', version: 1 },
  appliesTo: 'plan',
  sources: [
    {
      ref: 'Q10',
      quote:
        'Separate MMR and VAR are recommended for dose 1. The use of MMRV as dose 1 in children age 12-47 months is associated with higher risk of febrile seizures, compared with separate MMR and VAR.',
    },
    {
      ref: 'Q10',
      quote: 'If MMRV is preferred for dose 1 in children age 12-47 months, appropriate clinical advice should be given to the parent and consent obtained.',
    },
    { ref: 'Q8', quote: 'MMRV is recommended as a catch-up for dose 1 in children age 48 months to 12 years' },
  ],
  status: 'approved',
  approval: signedOff('NCIS: MMRV planned as dose 1 at 12-47 months is flagged for clinical advice and consent'),
  thresholdText: ['12-47 months', '48 months'],
  flaggedVaccine: 'MMRV',
  dose: 1,
  fromAgeMonths: 12,
  toAgeMonths: 47,
} as const satisfies Rule & { readonly flaggedVaccine: Vaccine; readonly dose: number; readonly fromAgeMonths: number; readonly toAgeMonths: number };

export const R7 = {
  key: { id: 'R7', version: 1 },
  antigens: ['measles', 'mumps', 'rubella'],
  appliesTo: 'past dose',
  sources: [
    {
      ref: 'Q11',
      quote:
        'infants aged six to eleven months travelling to countries with measles outbreaks or high measles incidence should receive an earlier dose of MMR vaccine',
    },
    { ref: 'Q11', quote: 'such infants should still complete the two-dose MMR vaccine series according to the National Childhood Immunisation Schedule' },
  ],
  status: 'approved',
  approval: signedOff('MOH: an MMR dose given for travel at 6-11 months does not replace either of the two NCIS doses'),
  thresholdText: ['six to eleven months'],
  fromAgeMonths: 6,
  toAgeMonths: 11,
  // Decision 2 (a) in spec 002: the travel reason is evidence; without it, a dose before 12 months falls under P3.
  requiresGivenForTravel: true,
} as const satisfies Rule & {
  readonly antigens: readonly Antigen[];
  readonly fromAgeMonths: number;
  readonly toAgeMonths: number;
  readonly requiresGivenForTravel: true;
};

// Proposed rules (QUESTIONS.md): the NCIS is silent, so each only escalates until the medical lead approves it (ADR 0006).

export const P1 = {
  key: { id: 'P1', version: 1 },
  appliesTo: 'both',
  status: 'proposed',
  silence: 'NCIS silent: spacing between two different live vaccines not given on the same day',
  precedents: ['F1'],
  proposes:
    'Of two different live vaccines given on different days, the later counts only 28 days or more after the earlier, with no grace; MMR and varicella products only.',
  minIntervalDays: 28,
} as const satisfies Rule & { readonly minIntervalDays: number };

export const P2 = {
  key: { id: 'P2', version: 2 },
  appliesTo: 'past dose',
  status: 'proposed',
  silence: 'NCIS silent: a grace period on minimum ages or intervals',
  precedents: ['F2'],
  proposes: 'A past dose up to 4 days early still counts, only against the minimums it names: R2, R4.',
  graceDays: 4,
  // Only past-dose minimums chosen one by one; never P1, P4, R7 or planning (QUESTIONS.md, P2). v2 adds R4 (spec 003).
  graceFor: ['R2', 'R4'],
} as const satisfies Rule & { readonly graceDays: number; readonly graceFor: readonly RuleId[] };

export const P3 = {
  key: { id: 'P3', version: 1 },
  antigens: ['measles', 'mumps', 'rubella', 'varicella'],
  appliesTo: 'past dose',
  status: 'proposed',
  silence: 'NCIS silent: a minimum age for an MMR or varicella dose to count, beyond R7',
  precedents: ['F3', 'F5'],
  proposes: 'An MMR or varicella dose counts only from 12 months of age, with no grace; R7 covers an earlier MMR dose given for travel.',
  minAgeMonths: 12,
} as const satisfies Rule & { readonly antigens: readonly Antigen[]; readonly minAgeMonths: number };

export const P4 = {
  key: { id: 'P4', version: 1 },
  antigens: ['varicella'],
  appliesTo: 'past dose',
  status: 'proposed',
  silence: 'NCIS silent: whether a past varicella dose 2 under 13, given at least 4 weeks but under 3 months after dose 1, counts',
  precedents: ['F4'],
  proposes: 'A past varicella dose 2 under 13 counts when given 28 days or more after dose 1, with no extra grace.',
  belowAgeYears: 13,
  minIntervalDays: 28,
} as const satisfies Rule & { readonly antigens: readonly Antigen[]; readonly belowAgeYears: number; readonly minIntervalDays: number };

export const P5 = {
  key: { id: 'P5', version: 1 },
  antigens: ['measles', 'mumps', 'rubella', 'varicella'],
  appliesTo: 'past dose',
  status: 'proposed',
  silence: 'NCIS silent: which earlier dose an interval is measured from when a dose did not count',
  // In force, the previous dose, counted or not (CDSi); out of force, the last dose that counted (spec 003, decision 1).
  precedents: ['F6', 'F7'],
  proposes: 'An interval is measured from the previous dose, whether or not it counted.',
} as const satisfies Rule & { readonly antigens: readonly Antigen[] };

export const RULES = { R1, R2, R3, R4, R5, R6, R7, P1, P2, P3, P4, P5 } as const satisfies Table<RuleId, Rule>;

/** A rule with one threshold widened to any number; its key and every other field stay as the table has them. */
type Varied<Rule, Threshold extends keyof Rule> = Omit<Rule, Threshold> & { readonly [K in Threshold]: number };
/**
 * The rules table with only the proposed thresholds a test may vary widened, so the engine can be given a variant of
 * them (invariant 6) while approved rules and every version stay literal.
 */
export type Rules = Omit<typeof RULES, 'P1' | 'P2' | 'P3' | 'P4'> & {
  readonly P1: Varied<typeof P1, 'minIntervalDays'>;
  readonly P2: Varied<typeof P2, 'graceDays'>;
  readonly P3: Varied<typeof P3, 'minAgeMonths'>;
  readonly P4: Varied<typeof P4, 'minIntervalDays'>;
};
