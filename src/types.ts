export type LineId = `S1-L${number}`;

export type Line = { readonly id: LineId; readonly text: string };

/** A calendar date as `YYYY-MM-DD`. */
export type IsoDate = string;

export type Antigen = 'measles' | 'mumps' | 'rubella';

export type KnowledgeRef = { readonly id: string; readonly version: number };

export type RuleRef = KnowledgeRef;

export type DimensionId = `date:${LineId}`;

export type Identity = { readonly name: string; readonly id: string };

/** The model's claim that a whole line of a source is a dose entry. */
export type Pointer = { readonly source: 'S1'; readonly line: number; readonly text: string };

export type ModelRequest = {
  readonly model: string;
  readonly system: string;
  readonly tools: readonly [];
  readonly messages: readonly { readonly role: 'user'; readonly content: string }[];
};

export type Entry = {
  readonly line: LineId;
  readonly product: KnowledgeRef;
  readonly antigens: readonly Antigen[];
  readonly readings: readonly [IsoDate, ...IsoDate[]];
};

export type Outcome = 'counts' | 'does_not_count';

/**
 * One item per reading of the pair's ambiguous entry, with `line` naming that entry; or a single item for the
 * later dose when neither entry is ambiguous. Settled and needs_review verdicts carry the same list.
 */
export type IntervalReading = { readonly line: LineId; readonly date: IsoDate; readonly intervalDays: number; readonly outcome: Outcome };

export type Verdict = { readonly line: LineId; readonly antigen: Antigen; readonly previous: LineId; readonly rule: RuleRef } & (
  | { readonly status: Outcome; readonly readings: readonly IntervalReading[] }
  | { readonly status: 'needs_review'; readonly splitBy: readonly DimensionId[]; readonly readings: readonly IntervalReading[] }
);

export type EscalationReason = 'pointer_rejected' | 'coverage_gap' | 'entry_unreadable' | 'too_many_ambiguous' | 'series_unsupported' | 'order_ambiguous';

export type Escalated = { readonly kind: 'escalated'; readonly reason: EscalationReason; readonly lines: readonly LineId[] };

export type Assessment =
  | { readonly kind: 'assessed'; readonly rulesEvaluated: readonly RuleRef[]; readonly entries: readonly Entry[]; readonly verdicts: readonly Verdict[] }
  | Escalated;

/** A row of docs/ncis-extract.md, which holds each source's document, section, URL and date. */
export type Ref = `Q${1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11}` | 'L1';

/** Verbatim text from the quoted part of a ref's row. */
export type Citation = { readonly ref: Ref; readonly quote: string };

/** A simulated sign-off by the medical lead's role (ADR 0011); not access control. */
export type Approval = { readonly role: 'medical lead'; readonly basis: string; readonly date: IsoDate; readonly simulated: true };

export type ApprovedItem = {
  readonly key: KnowledgeRef;
  readonly sources: readonly [Citation, ...Citation[]];
  readonly status: 'approved';
  readonly approval: Approval;
};
