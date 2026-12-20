export type LineId = `S1-L${number}`;

export type Line = { readonly id: LineId; readonly text: string };

/** A line of S2, the parent's recollection (decision 3): a lead at most, so its id can't be an entry's. */
export type RecollectionLineId = `S2-L${number}`;

export type RecollectionLine = { readonly id: RecollectionLineId; readonly text: string };

/** Two entries that may be the same dose: a proposal for a person to confirm, never merged (invariant 5). */
export type ProposedLink = readonly [LineId, LineId];

/** A calendar date as `YYYY-MM-DD`. */
export type IsoDate = string;

export type Antigen = 'measles' | 'mumps' | 'rubella' | 'varicella';

/** The vaccines the NCIS names (Q4, Q9). */
export type Vaccine = 'MMR' | 'VAR' | 'MMRV';

export type KnowledgeRef = { readonly id: string; readonly version: number };

export type RuleRef = KnowledgeRef;

/**
 * An ambiguous date, an unsupported entry's content, a proposed rule evaluated in force and out of force (ADR 0002), or
 * a conflict pair read as separate doses or one dose (spec 008).
 */
export type DimensionId = `date:${LineId}` | `product:${LineId}` | `rule:P${number}` | `link:${LineId}~${LineId}`;

/** The child's synthetic date of birth and the visit, which is the as-of date (invariant 9). */
export type Child = { readonly dob: IsoDate; readonly visit: IsoDate };

export type Identity = { readonly name: string; readonly id: string };

/** The model's claim about a whole line of a source; the source's kind decides what the line can be. */
export type Pointer = { readonly source: 'S1' | 'S2'; readonly line: number; readonly text: string };

/** An entry read with an approved alias: its product and the antigens the product holds. */
export type ReadEntry = {
  readonly line: LineId;
  readonly product: KnowledgeRef;
  /** The approved alias verification read the product from, so the trace links alias → product → antigens. */
  readonly alias: KnowledgeRef;
  readonly antigens: readonly Antigen[];
  readonly readings: readonly [IsoDate, ...IsoDate[]];
  /** The clinic stamp the line ends with, if any: a second recorder is what makes a possible conflict (spec 008). */
  readonly recorder?: string;
};

/**
 * A dated entry whose product can't be mapped (SPEC.md, Products): `unsupported` under its policy, never zero doses.
 * A proposed alias names itself as awaiting approval. Its content is a `product:` dimension (QUESTIONS.md).
 */
export type UnsupportedEntry = {
  readonly line: LineId;
  readonly readings: readonly [IsoDate, ...IsoDate[]];
  readonly status: 'unsupported';
  readonly policy: KnowledgeRef;
  readonly awaitingApproval?: KnowledgeRef;
  /** The clinic stamp the line ends with, if any, kept for when an approval reads its product (spec 008). */
  readonly recorder?: string;
};

export type Entry = ReadEntry | UnsupportedEntry;

/**
 * A dose's outcome in one world. `extraneous` is a dose after the series is complete (ADR 0003); `undecided` is a dose
 * no approved or in-force rule judges (spec 003, decision 2), so it is never a verdict's status.
 */
export type Outcome = 'counts' | 'does_not_count' | 'extraneous' | 'undecided';

/** For one reading of a dimension that splits a verdict, the outcomes the dose has in the worlds with that reading. */
/** The days from an earlier dose that a dose's interval was measured over. */
export type Interval = { readonly from: LineId; readonly days: number };

export type Alternative = {
  readonly dimension: DimensionId;
  readonly reading: string;
  readonly outcomes: readonly Outcome[];
  /** The intervals measured in this reading's worlds, so a reviewer sees why each outcome follows. */
  readonly intervals: readonly Interval[];
};

/** The nurse's answer to a date question: one of the entry's readings, or "I don't know", which pins nothing (ADR 0002). */
export type Answer = { readonly line: LineId; readonly reading: IsoDate | "I don't know" };

/**
 * The why-trace of a verdict (ADR 0011): references, not copies. The rules that decided it in any world; the lines it
 * used (the dose, its baselines, and the doses that completed the series); the dose's product and the alias it was read
 * from; the lines whose travel input decided it, when R7 did; the child's birth date, when an age did; the dimensions that
 * split it or could have decided it; and the approvals and answers it relied on.
 */
export type Because = {
  readonly rules: readonly RuleRef[];
  readonly lines: readonly LineId[];
  readonly product: KnowledgeRef;
  readonly alias: KnowledgeRef;
  readonly travel?: readonly LineId[];
  /** The child's fields an age that decided it was taken from (spec 003 decision 3). */
  readonly child?: readonly (keyof Child)[];
  readonly dimensions: readonly DimensionId[];
  /** The approvals that pinned one of its dimensions or read one of its lines' products, when any did. */
  readonly approvals?: readonly KnowledgeRef[];
  /** The nurse's answers that pinned a date it relied on, when any did. */
  readonly answers?: readonly (Answer & { readonly reading: IsoDate })[];
};

export type Verdict = { readonly line: LineId; readonly antigen: Antigen; readonly because: Because } & (
  | { readonly status: Exclude<Outcome, 'undecided'> }
  | { readonly status: 'needs_review'; readonly splitBy: readonly [DimensionId, ...DimensionId[]]; readonly alternatives: readonly Alternative[] }
);

/** Escalations by pointer verification, before any entry is accepted. */
export type VerificationReason = 'pointer_rejected' | 'coverage_gap' | 'entry_unreadable';

/** Escalations by the engine, after verification: they keep the verified entries as evidence (ADR 0011). */
export type EngineReason = 'too_many_worlds' | 'outside_child_dates' | 'outside_ncis_ages';

/** Escalations by the agent boundary: a blocked identity value, the step budget, or a final answer that isn't the JSON asked for. */
export type AgentReason = 'identity_leak' | 'step_budget' | 'answer_unreadable';

export type Escalated = { readonly kind: 'escalated'; readonly lines: readonly LineId[] } & (
  | { readonly reason: VerificationReason | AgentReason }
  | { readonly reason: 'agent_escalated'; readonly commentary: string }
  | { readonly reason: EngineReason; readonly entries: readonly Entry[] }
);

/**
 * Why a plan says what it does (ADR 0011): the rules that set its date, product choice and flags; the doses it was
 * measured from (or that completed the series, or an unsupported entry that could change it); the child's dates its ages
 * and planned day came from; the dimensions that moved its date or split it; and the approvals and answers that pinned
 * one of those dimensions, such as the baseline P5 chose or the date an answer gave.
 */
export type PlanBecause = {
  readonly rules: readonly RuleRef[];
  readonly lines: readonly LineId[];
  readonly child: readonly (keyof Child)[];
  readonly dimensions: readonly DimensionId[];
  readonly approvals?: Because['approvals'];
  readonly answers?: Because['answers'];
};

/**
 * The next dose of one antigen (spec 003 check 11): due, with its earliest date, the vaccines that may give it and the
 * rules that flag it; complete; or needs_review, when the worlds disagree or an unsupported entry could change it.
 */
export type Plan = { readonly antigen: Antigen; readonly because: PlanBecause } & (
  | { readonly status: 'due'; readonly dose: 1 | 2; readonly earliest: IsoDate; readonly vaccines: readonly Vaccine[]; readonly flags: readonly RuleRef[] }
  | { readonly status: 'complete' }
  | { readonly status: 'needs_review'; readonly splitBy: readonly DimensionId[] }
);

/** The one question a case asks (SPEC.md invariant 3): its policy, the date it is about, its wording and the answers it takes. */
export type Question = {
  readonly policy: KnowledgeRef;
  readonly dimension: `date:${LineId}`;
  readonly text: string;
  readonly answers: readonly (IsoDate | "I don't know")[];
};

/** An assessment with a plan per antigen, the question to ask, and the proposed items a split turns on, when there are any. */
export type Assessment =
  | {
      readonly kind: 'assessed';
      readonly rulesEvaluated: readonly RuleRef[];
      readonly entries: readonly Entry[];
      readonly verdicts: readonly Verdict[];
      readonly plan: readonly Plan[];
      readonly question?: Question;
      readonly awaitingApproval?: readonly KnowledgeRef[];
      /** Recollection lines a person may follow up; never entries, and absent when there are none (invariant 4). */
      readonly leads?: readonly RecollectionLineId[];
      readonly proposedLinks?: readonly ProposedLink[];
    }
  | Escalated;

/** What the case screen may cite of a knowledge item: its status with citations and approval, its silence, or a policy's source. */
export type CitedItem =
  | { readonly key: KnowledgeRef; readonly source: string }
  | { readonly key: KnowledgeRef; readonly status: 'approved'; readonly sources: readonly Citation[]; readonly approval: Approval }
  | { readonly key: KnowledgeRef; readonly status: 'proposed'; readonly silence: string };

/** A case's masked lines, or none when an identity value survived masking (ADR 0007). */
/** A pair that may record one dose, citing the policy that found it (spec 008 decision 1). */
export type SameDoseProposal = { readonly lines: ProposedLink; readonly policy: KnowledgeRef };

/**
 * A case's data problems as written, by line id and knowledge key only, so no identity value can reach it (spec 008
 * decision 4). Not scored against ground truth.
 */
export type Quality = {
  readonly case: string;
  readonly possibleDuplicates: readonly SameDoseProposal[];
  readonly possibleConflicts: readonly SameDoseProposal[];
  readonly missingLot: readonly LineId[];
  readonly unknownProducts: readonly { readonly line: LineId; readonly awaitingApproval?: KnowledgeRef }[];
  readonly twoReadings: readonly LineId[];
  readonly unreadDates: readonly LineId[];
  readonly leads: readonly RecollectionLineId[];
};

export type Sources = { readonly withheld: true } | { readonly S1: readonly Line[]; readonly S2?: readonly RecollectionLine[] };

/** What the case API serves (spec 006 check 2): everything the screen shows comes from here. */
export type CasePayload = {
  /** Who read the booklet: the recorded model reply of a demo case, or code alone, as the operations view reads a generated case. */
  readonly reader: 'replay' | 'code';
  readonly sources: Sources;
  readonly assessment: Assessment;
  readonly knowledge: readonly CitedItem[];
  /** The approval records submitted with the request: none until the screen takes approvals. */
  readonly approvals: readonly ApprovalRecord[];
  /** The case's validated synthetic dates (spec 013): the as-of visit and the birth date its ages were taken from. */
  readonly child: Child;
  /** Each due plan row's earliest date against the visit, worded by the server for the screen to show as written. */
  readonly dueRelations: readonly { readonly antigen: Antigen; readonly relation: VisitRelation }[];
};

export type VisitRelation =
  'Can be given at this visit (due since this date)' | 'Can be given at this visit (due from this date)' | 'Not yet due at this visit';

/** A row of docs/ncis-extract.md, which holds each source's document, section, URL and date. */
export type Ref = `Q${1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11}` | 'L1' | 'L2' | 'L3';

/** Verbatim text from the quoted part of a ref's row. */
export type Citation = { readonly ref: Ref; readonly quote: string };

/** A simulated sign-off by the medical lead's role (ADR 0011); not access control. */
export type Approval = { readonly role: 'medical lead'; readonly basis: string; readonly date: IsoDate; readonly simulated: true };

/** A sign-off submitted for a proposed item at its current version (ADR 0011): it pins that item in force, nothing else. */
export type ApprovalRecord = { readonly item: KnowledgeRef } & Approval;

/** A row of the extract's foreign-precedent section: never Singapore policy (ADR 0006). */
export type PrecedentRef = 'F1' | 'F2' | 'F3' | 'F4' | 'F5' | 'F6' | 'F7';

type Approved = { readonly status: 'approved'; readonly sources: readonly [Citation, ...Citation[]]; readonly approval: Approval };

/** A proposed item only escalates (ADR 0006), so it has no approval; it says which source is silent instead. */
type Proposed = { readonly status: 'proposed'; readonly silence: `${'NCIS' | 'Label'} silent: ${string}`; readonly approval?: never };

export type KnowledgeItem = { readonly key: KnowledgeRef } & (Approved | Proposed);

export type ApprovedItem = Extract<KnowledgeItem, { readonly status: 'approved' }>;

/** Whether a rule plans the next dose, judges a past dose, or both (SPEC.md, R1–R7). */
export type AppliesTo = 'plan' | 'past dose' | 'both';

/**
 * An approved rule names the wording of its thresholds ("4 weeks"), which must lie inside one of its quotes;
 * a proposed rule names its external precedents instead, and what it would decide in one line, as QUESTIONS.md proposes it.
 */
export type Rule = { readonly key: KnowledgeRef; readonly appliesTo: AppliesTo } & (
  | (Approved & { readonly thresholdText: readonly [string, ...string[]] })
  | (Proposed & { readonly precedents: readonly [PrecedentRef, ...PrecedentRef[]]; readonly proposes: string })
);

/** A knowledge table whose every entry is filed under its own id, so `R3` can't sit under key `R2`. */
export type Table<Id extends string, Item> = { readonly [K in Id]: Item & { readonly key: { readonly id: K } } };

/** How the operations view counts a case (spec 009): held for review includes an unconfirmed possible same dose (invariant 5). */
export type CaseStatus = 'settled' | 'needs_review' | 'escalated';

/** Case ids with their count, so a screen never counts (invariant 2). */
export type CaseList = { readonly count: number; readonly cases: readonly string[] };

/** Why a held case is held, read from its assessment only, so a record problem such as a missing lot is never a reason. */
export type HeldReason =
  | { readonly reason: Escalated['reason'] }
  | { readonly reason: 'possible_same_dose' | 'unknown_product' | 'date_question' }
  | { readonly reason: 'awaiting_approval'; readonly item: KnowledgeRef; readonly kind: 'mapping' | 'rule' };

/** One item of the knowledge base as the operations view lists it (spec 018), with the cases it holds while proposed. */
export type KnowledgeEntry = {
  readonly item: KnowledgeRef;
  readonly kind: 'rule' | 'product' | 'name' | 'policy';
  readonly status: 'approved' | 'proposed' | 'policy';
  /** A name the model proposed (spec 017). */
  readonly by?: 'model';
  /** The sign-off's basis, what the source is silent on, or a policy's source. */
  readonly note: string;
  /** What a proposed rule would decide. */
  readonly proposes?: string;
  /** The extract's references: quotes for an approved item, precedents for a proposed rule. */
  readonly cites: readonly string[];
  readonly holds: number;
};

/** What the operations view serves (spec 009 check 2), computed on request from the S5a cases read by code. */
export type ProposalView = {
  readonly by: 'model';
  readonly product: string;
  readonly antigens: readonly Antigen[];
  readonly reason: string;
  readonly evidence: readonly { readonly case: string; readonly line: LineId; readonly text: string }[];
  /** How many lines the model read it in, served so the view counts nothing. */
  readonly lines: number;
};

export type OpsPayload = {
  readonly reader: 'code';
  /** The longest approval basis the server accepts, in characters as the browser counts them. */
  readonly basisLimit: number;
  /** Cases that wait for a person: those needing review plus those escalated. Served, so the screen counts nothing. */
  readonly waiting: number;
  readonly period: { readonly from: IsoDate; readonly to: IsoDate };
  readonly clinics: number;
  readonly approvals: readonly ApprovalRecord[];
  readonly byClinic: readonly ({ readonly clinic: string } & Readonly<Record<CaseStatus, CaseList>>)[];
  readonly totals: Readonly<Record<CaseStatus, CaseList>>;
  /** Ranked by count. */
  readonly held: readonly (HeldReason & CaseList)[];
  /** A name the model proposed (spec 017) carries what it reads as, the model's reason and the masked lines it read. */
  readonly awaiting: readonly (Extract<HeldReason, { reason: 'awaiting_approval' }> & CaseList & { readonly proposal?: ProposalView })[];
  readonly knowledge: readonly KnowledgeEntry[];
  readonly recordProblems: readonly ({ readonly field: Exclude<keyof Quality, 'case'> } & CaseList)[];
  readonly time: {
    readonly assumptions: readonly { readonly status: CaseStatus; readonly minutes: number; readonly source: 'assumption' }[];
    readonly total: {
      readonly minutes: number;
      /** The minutes rounded to the nearest hour, for the view to show as an estimate. */
      readonly hours: number;
      readonly terms: readonly { readonly status: CaseStatus; readonly count: number; readonly minutes: number }[];
    };
  };
  /** The cases whose status the approvals moved, against the same cases with no approvals. */
  readonly changes: {
    readonly count: number;
    readonly cases: readonly { readonly case: string; readonly clinic: string; readonly before: CaseStatus; readonly after: CaseStatus }[];
  };
};
