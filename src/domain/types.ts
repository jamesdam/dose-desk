export const ANTIGENS = ['measles', 'mumps', 'rubella', 'varicella'] as const;
export type Antigen = (typeof ANTIGENS)[number];

/** Calendar date as YYYY-MM-DD. No times, no time zones. */
export type IsoDate = string;

export type Status = 'approved' | 'proposed';

export type Verdict = 'counts' | 'does_not_count' | 'needs_review';

export interface Citation {
  /** Reference into docs/ncis-extract.md, e.g. "Q5". Null when the NCIS is silent. */
  ref: string | null;
  page?: number;
  quote?: string;
  note?: string;
}

interface RuleBase {
  id: string;
  status: Status;
  cite: Citation;
  description: string;
}

export interface SeriesRule extends RuleBase {
  kind: 'series';
  antigens: Antigen[];
  doses: number;
}

export interface MinIntervalRule extends RuleBase {
  kind: 'min_interval';
  antigens: Antigen[];
  /** Exactly one of days or months. */
  days?: number;
  months?: number;
  /** Applies when the age at the later dose is in [ageFromYears, ageBelowYears). */
  ageFromYears?: number;
  ageBelowYears?: number;
}

export interface MinAgeRule extends RuleBase {
  kind: 'min_age';
  antigens: Antigen[];
  months: number;
}

export interface LiveSpacingRule extends RuleBase {
  kind: 'live_spacing';
  days: number;
}

export interface GraceRule extends RuleBase {
  kind: 'grace';
  days: number;
}

export type Rule = SeriesRule | MinIntervalRule | MinAgeRule | LiveSpacingRule | GraceRule;

export interface Ruleset {
  id: string;
  version: string;
  source: { title: string; updated: IsoDate; url: string };
  /** Oldest and youngest ages (in years) the ruleset covers. */
  coversAgeYears: { from: number; below: number };
  rules: Rule[];
}

export interface ProductMapping {
  name: string;
  aliases: string[];
  antigens: Antigen[];
  status: Status;
  note?: string;
}

export interface BrandTable {
  version: string;
  products: ProductMapping[];
}

/**
 * A dose as the rules engine sees it: one date, a list of antigens.
 * Built by code from source spans, never by the model.
 */
export interface EngineDose {
  id: string;
  date: IsoDate;
  antigens: Antigen[];
}

export interface Reason {
  ruleId: string;
  message: string;
}

export interface DoseAntigenResult {
  doseId: string;
  antigen: Antigen;
  verdict: Exclude<Verdict, 'needs_review'>;
  reasons: Reason[];
}

export interface AntigenPlan {
  antigen: Antigen;
  validDoses: number;
  required: number;
  complete: boolean;
  /** Earliest date the next dose may be given, if one is needed. */
  nextDoseEarliest: IsoDate | null;
  reasons: Reason[];
}

/** The engine's output for one fully specified world. */
export interface WorldResult {
  doses: DoseAntigenResult[];
  plan: AntigenPlan[];
}
