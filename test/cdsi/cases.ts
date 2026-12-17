/**
 * Spec 003 check 12 and row C1 (docs/ncis-extract.md): 14 cases from CDC's *CDSi Test Cases – Healthy Childhood and
 * Adult* v4.47. Source: U.S. Centers for Disease Control and Prevention. Use of this material does not imply endorsement
 * by CDC. `cdc` keeps CDC's values verbatim from the workbook's "FITS Exported TestCases" sheet, under its column
 * names, with its date serials written as ISO dates; only the doses and, where the spec compares a plan, the forecast's
 * earliest date are kept. `singapore` is our expectation, kept apart: the status of each dose, the planned date, and the
 * deviation from CDC's result with the rule or decision that causes it. The cases are synthetic: dates only, no patient.
 */
import type { IsoDate } from '../../src/types.ts';

type CdcDose = {
  readonly Date_Administered: IsoDate;
  readonly Vaccine_Name: 'M-M-R II' | 'VARIVAX';
  readonly Evaluation_Status: 'Valid' | 'Not Valid';
  readonly Evaluation_Reason?: string;
};

export type CdsiCase = {
  readonly cdc: {
    readonly CDC_Test_ID: string;
    readonly Test_Case_Name: string;
    readonly DOB: IsoDate;
    readonly Assessment_Date: IsoDate;
    readonly doses: readonly CdcDose[];
    readonly Earliest_Date?: IsoDate;
  };
  readonly singapore: {
    readonly statuses: readonly ('counts' | 'does_not_count' | 'needs_review')[];
    readonly plan?: { readonly earliest: IsoDate };
    readonly deviation?: { readonly names: 'P1' | 'P2' | 'P3' | 'P4' | 'decision 5'; readonly why: string };
  };
};

export const CASES: readonly CdsiCase[] = [
  {
    cdc: {
      CDC_Test_ID: '2013-0540',
      Test_Case_Name: 'MMR # 1 at 12 months-5 days',
      DOB: '2025-10-14',
      Assessment_Date: '2026-10-09',
      doses: [{ Date_Administered: '2026-10-09', Vaccine_Name: 'M-M-R II', Evaluation_Status: 'Not Valid', Evaluation_Reason: 'Age: Too Young' }],
    },
    singapore: {
      statuses: ['needs_review'],
      deviation: { names: 'P3', why: 'P3 (a first dose counts only from the first birthday) is proposed, so a dose before it is reviewed, not rejected' },
    },
  },
  {
    cdc: {
      CDC_Test_ID: '2013-0541',
      Test_Case_Name: 'MMR # 1 at 12 months-4 days',
      DOB: '2025-10-13',
      Assessment_Date: '2026-10-09',
      doses: [{ Date_Administered: '2026-10-09', Vaccine_Name: 'M-M-R II', Evaluation_Status: 'Valid' }],
    },
    singapore: {
      statuses: ['needs_review'],
      deviation: { names: 'P3', why: "P3 is proposed, and P2's grace applies to chosen intervals, never to an age (QUESTIONS.md, P2)" },
    },
  },
  {
    cdc: {
      CDC_Test_ID: '2013-0542',
      Test_Case_Name: 'MMR # 1 at 12 months',
      DOB: '2025-10-09',
      Assessment_Date: '2026-10-09',
      doses: [{ Date_Administered: '2026-10-09', Vaccine_Name: 'M-M-R II', Evaluation_Status: 'Valid' }],
      Earliest_Date: '2026-11-09',
    },
    singapore: {
      statuses: ['counts'],
      plan: { earliest: '2026-11-06' },
      deviation: {
        names: 'decision 5',
        why: "The NCIS has no dose 2 age of 13 months: dose 2 is planned R2's 4 weeks after dose 1, flagged with R1's 15 months",
      },
    },
  },
  {
    cdc: {
      CDC_Test_ID: '2013-0544',
      Test_Case_Name: 'Dose 1 to dose 2 interval 28 days ',
      DOB: '2024-09-11',
      Assessment_Date: '2026-10-09',
      doses: [
        { Date_Administered: '2026-09-11', Vaccine_Name: 'M-M-R II', Evaluation_Status: 'Valid' },
        { Date_Administered: '2026-10-09', Vaccine_Name: 'M-M-R II', Evaluation_Status: 'Valid' },
      ],
    },
    singapore: { statuses: ['counts', 'counts'] },
  },
  {
    cdc: {
      CDC_Test_ID: '2013-0573',
      Test_Case_Name: 'Dose 1 to dose 2 interval 28 days-5 days',
      DOB: '2024-06-16',
      Assessment_Date: '2026-10-09',
      doses: [
        { Date_Administered: '2026-09-16', Vaccine_Name: 'M-M-R II', Evaluation_Status: 'Valid' },
        { Date_Administered: '2026-10-09', Vaccine_Name: 'M-M-R II', Evaluation_Status: 'Not Valid', Evaluation_Reason: 'Interval: too Soon' },
      ],
      Earliest_Date: '2026-11-06',
    },
    singapore: { statuses: ['counts', 'does_not_count'], plan: { earliest: '2026-11-06' } },
  },
  {
    cdc: {
      CDC_Test_ID: '2013-0574',
      Test_Case_Name: 'Dose 1 to dose 2 interval 28-4 days ',
      DOB: '2025-08-15',
      Assessment_Date: '2026-10-09',
      doses: [
        { Date_Administered: '2026-09-15', Vaccine_Name: 'M-M-R II', Evaluation_Status: 'Valid' },
        { Date_Administered: '2026-10-09', Vaccine_Name: 'M-M-R II', Evaluation_Status: 'Valid' },
      ],
    },
    singapore: {
      statuses: ['counts', 'needs_review'],
      deviation: { names: 'P2', why: "P2's 4-day grace is proposed, so a dose 24 days after dose 1 is reviewed" },
    },
  },
  {
    cdc: {
      CDC_Test_ID: '2013-0545',
      Test_Case_Name: 'MMR and VZ given at age 12 months',
      DOB: '2025-10-09',
      Assessment_Date: '2026-10-09',
      doses: [
        { Date_Administered: '2026-10-09', Vaccine_Name: 'M-M-R II', Evaluation_Status: 'Valid' },
        { Date_Administered: '2026-10-09', Vaccine_Name: 'VARIVAX', Evaluation_Status: 'Valid' },
      ],
    },
    singapore: { statuses: ['counts', 'counts'] },
  },
  {
    cdc: {
      CDC_Test_ID: '2013-0546',
      Test_Case_Name: 'Doses 1 and 2 of MMR and VZ at ages 12 and 13 months',
      DOB: '2025-09-09',
      Assessment_Date: '2026-10-09',
      doses: [
        { Date_Administered: '2026-09-09', Vaccine_Name: 'M-M-R II', Evaluation_Status: 'Valid' },
        { Date_Administered: '2026-09-09', Vaccine_Name: 'VARIVAX', Evaluation_Status: 'Valid' },
        { Date_Administered: '2026-10-09', Vaccine_Name: 'M-M-R II', Evaluation_Status: 'Valid' },
        { Date_Administered: '2026-10-09', Vaccine_Name: 'VARIVAX', Evaluation_Status: 'Valid' },
      ],
    },
    singapore: {
      statuses: ['counts', 'counts', 'counts', 'needs_review'],
      deviation: { names: 'P4', why: 'Under 13, R3 plans varicella dose 2 3 months after dose 1; P4, which would accept 28 days, is proposed' },
    },
  },
  {
    cdc: {
      CDC_Test_ID: '2013-0547',
      Test_Case_Name: 'VZ to MMR interval 28-1 day = invalid MMR',
      DOB: '2025-09-10',
      Assessment_Date: '2026-10-09',
      doses: [
        { Date_Administered: '2026-09-12', Vaccine_Name: 'VARIVAX', Evaluation_Status: 'Valid' },
        { Date_Administered: '2026-10-09', Vaccine_Name: 'M-M-R II', Evaluation_Status: 'Not Valid', Evaluation_Reason: 'Live Virus Conflict' },
      ],
    },
    singapore: {
      statuses: ['counts', 'needs_review'],
      deviation: { names: 'P1', why: "P1's 28 days between different live vaccines is proposed, so an MMR dose 27 days after VAR is reviewed" },
    },
  },
  {
    cdc: {
      CDC_Test_ID: '2013-0548',
      Test_Case_Name: 'VZ given at age 12 mo; MMR at age 12 mo+28 days',
      DOB: '2025-09-11',
      Assessment_Date: '2026-10-09',
      doses: [
        { Date_Administered: '2026-09-11', Vaccine_Name: 'VARIVAX', Evaluation_Status: 'Valid' },
        { Date_Administered: '2026-10-09', Vaccine_Name: 'M-M-R II', Evaluation_Status: 'Valid' },
      ],
    },
    singapore: { statuses: ['counts', 'counts'] },
  },
  {
    cdc: {
      CDC_Test_ID: '2013-0808',
      Test_Case_Name: 'Dose 1 to dose 2 interval 28-1 days  in child < 13 years',
      DOB: '2025-09-11',
      Assessment_Date: '2026-10-09',
      doses: [
        { Date_Administered: '2026-09-12', Vaccine_Name: 'VARIVAX', Evaluation_Status: 'Valid' },
        { Date_Administered: '2026-10-09', Vaccine_Name: 'VARIVAX', Evaluation_Status: 'Not Valid', Evaluation_Reason: 'Interval: too Soon' },
      ],
    },
    singapore: {
      statuses: ['counts', 'needs_review'],
      deviation: { names: 'P4', why: 'Under 13, only proposed P4 judges a past varicella dose 2 under 3 months (decision 2)' },
    },
  },
  {
    cdc: {
      CDC_Test_ID: '2013-0809',
      Test_Case_Name: 'Dose 1 to dose 2 interval 28 days  in child < 13 yrs old',
      DOB: '2017-07-11',
      Assessment_Date: '2026-10-09',
      doses: [
        { Date_Administered: '2026-09-11', Vaccine_Name: 'VARIVAX', Evaluation_Status: 'Valid' },
        { Date_Administered: '2026-10-09', Vaccine_Name: 'VARIVAX', Evaluation_Status: 'Valid' },
      ],
    },
    singapore: {
      statuses: ['counts', 'needs_review'],
      deviation: { names: 'P4', why: 'Under 13, only proposed P4 judges a past varicella dose 2 under 3 months (decision 2)' },
    },
  },
  {
    cdc: {
      CDC_Test_ID: '2013-0810',
      Test_Case_Name: 'Dose 1 to dose 2 interval 28-5 days  in child \u2265 13 yrs old',
      DOB: '2013-06-16',
      Assessment_Date: '2026-10-09',
      doses: [
        { Date_Administered: '2026-09-16', Vaccine_Name: 'VARIVAX', Evaluation_Status: 'Valid' },
        { Date_Administered: '2026-10-09', Vaccine_Name: 'VARIVAX', Evaluation_Status: 'Not Valid', Evaluation_Reason: 'Interval: too Soon' },
      ],
    },
    singapore: { statuses: ['counts', 'does_not_count'] },
  },
  {
    cdc: {
      CDC_Test_ID: '2013-0811',
      Test_Case_Name: 'Dose 1 to dose 2 interval 28-4 days  in child \u2265 13 years old',
      DOB: '2013-06-15',
      Assessment_Date: '2026-10-09',
      doses: [
        { Date_Administered: '2026-09-15', Vaccine_Name: 'VARIVAX', Evaluation_Status: 'Valid' },
        { Date_Administered: '2026-10-09', Vaccine_Name: 'VARIVAX', Evaluation_Status: 'Valid' },
      ],
    },
    singapore: {
      statuses: ['counts', 'needs_review'],
      deviation: { names: 'P2', why: "At 13 or older R4 needs 4 weeks; P2 v2's 4-day grace is proposed, so 24 days is reviewed" },
    },
  },
];
