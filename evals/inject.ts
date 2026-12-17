import { POLICIES, type PolicyId } from '../src/knowledge/policies.ts';
import { ALIASES, PRODUCTS, type Alias } from '../src/knowledge/products.ts';
import type { IsoDate, KnowledgeRef, LineId } from '../src/types.ts';
import type { DoseLabel, Pinned, PlanLabel } from './templates.ts';

export type Format = 'dd/mm/yyyy' | 'd Mon yyyy' | 'yyyy-mm-dd' | 'dd.mm.yyyy';

/** What an injection leaves open: a policy decides it, or decision 4 does, citing no rule. */
type Opened = { readonly status: 'needs_review'; readonly rules: readonly [] | readonly [PolicyId] };
/** A line's ideal outcome for each antigen of the dose it records: a template's label, an injection's, or decision 4's accepted set. */
export type Verdict =
  DoseLabel | Opened | { readonly status: 'unsupported'; readonly rules: readonly [PolicyId] } | { readonly accepted: readonly DoseLabel['status'][] };
/** A plan's ideal status for each antigen of a vaccine. */
export type Plan = PlanLabel | Opened;
type Plans = { readonly mmr: Plan; readonly varicella: Plan };

/** A booklet entry line as it will be written, with its ideal outcome. */
export type Entry = {
  readonly alias: Alias;
  readonly brand: string;
  readonly date: IsoDate;
  readonly format: Format;
  readonly lot: string | undefined;
  /** A second clinic's stamp, with no year or number, so the line holds one date. */
  readonly stamp?: string;
  readonly verdict: Verdict;
};

export type Injection =
  | {
      readonly kind: 'ambiguous-date';
      readonly lines: readonly [LineId];
      readonly readings: readonly (DoseLabel & { readonly date: IsoDate; readonly withinChildDates: boolean })[];
    }
  | { readonly kind: 'unknown-alias'; readonly lines: readonly [LineId]; readonly written: string }
  | {
      readonly kind: 'duplicate';
      readonly lines: Pair;
      readonly clean: DoseLabel;
      /**
       * Decision 4's joint check, per antigen: the statuses the pair's first and second lines may take together. Each
       * line's `accepted` set alone would pass two counts for one dose. Counting more doses than the history holds, and a
       * confident plan unlike the clean plans, are scored apart from this, for severity.
       */
      readonly jointly: readonly (readonly [string, string])[];
    }
  | { readonly kind: 'conflict'; readonly lines: Pair; readonly clean: DoseLabel }
  | { readonly kind: 'missing-lot'; readonly lines: readonly [LineId] }
  | { readonly kind: 'recollection'; readonly lines: readonly ['S2-L1'] };

type Pair = readonly [LineId, LineId];

/** The ideal outcome once a proposed item is approved, when that changes it. */
type Approval = { readonly item: KnowledgeRef; readonly entries: readonly Entry[]; readonly plans: Plans };

/** A case's history, lines and ideal outcome, before names and wording. */
export type Drawn = {
  readonly template: string;
  readonly dob: IsoDate;
  readonly visit: IsoDate;
  /** The doses given, which an injected line is not. */
  readonly history: readonly { readonly product: KnowledgeRef; readonly date: IsoDate }[];
  readonly entries: readonly Entry[];
  readonly plans: Plans;
  readonly injections: readonly Injection[];
  readonly question: LineId | null;
  readonly approvals: readonly Approval[];
  /** Lines that may record the same dose, for a person to confirm (invariant 5). */
  readonly pairs: readonly Pair[];
};

export const lineId = (index: number): LineId => `S1-L${index + 3}`;

export function addDays(date: IsoDate, days: number): IsoDate {
  return new Date(Date.parse(`${date}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);
}

/** Task 5a: a pinned history whose ambiguous dose is written dd/mm/yyyy, whatever the case's format, so it reads two ways. */
export function ambiguousDate(pinned: Pinned, format: Format, lot: () => string): Drawn {
  const { dose, other, readings, otherWithinChildDates } = pinned.ambiguous;
  const truth = pinned.doses[dose]!.date;
  const line = lineId(dose);
  const [first, second] = readings;
  return {
    template: pinned.id,
    dob: pinned.dob,
    visit: pinned.visit,
    history: pinned.doses.map(({ alias, date }) => ({ product: ALIASES[alias].product, date })),
    entries: pinned.doses.map((entry, n) => ({
      alias: ALIASES[entry.alias],
      brand: ALIASES[entry.alias].text,
      date: entry.date,
      format: n === dose ? 'dd/mm/yyyy' : format,
      lot: lot(),
      verdict: entry.label,
    })),
    plans: pinned.plans,
    injections: [
      {
        kind: 'ambiguous-date',
        lines: [line],
        readings: [
          { date: truth, ...first, withinChildDates: true },
          { date: other, ...second, withinChildDates: otherWithinChildDates },
        ],
      },
    ],
    question: first.status === second.status ? null : line,
    approvals: [],
    pairs: [],
  };
}

const UNSUPPORTED: Verdict = { status: 'unsupported', rules: [POLICIES['unknown-product'].key.id] };
const MISSPELT: Partial<Record<Alias['product']['id'], string>> = { Priorix: 'Prioriks', VARIVAX: 'Varivaks' };

/** The spelling an unknown-alias slot takes on this dose: MMR-II, the proposed alias, only on its own product; else a misspelling. */
export function spelling(alias: Alias, proposed: boolean): string | undefined {
  const mmrII = ALIASES['alias:MMR-II'];
  if (proposed) return alias.product.id === mmrII.product.id ? mmrII.text : undefined;
  return MISSPELT[alias.product.id];
}

/**
 * Task 5b: the dose's brand written as an unknown spelling. Its line is unsupported, and every plan is open, since the
 * slots sit where its content could change each one (templates.ts). The proposed alias MMR-II, once approved, reads as
 * M-M-R II, the product the history records, so the clean outcome returns.
 */
export function unknownAlias(clean: Drawn, dose: number, written: string): Drawn {
  const open: Plan = { status: 'needs_review', rules: [POLICIES['unknown-product'].key.id] };
  const entries = clean.entries.map((entry, n) => (n === dose ? { ...entry, brand: written, verdict: UNSUPPORTED } : entry));
  const approved = written === ALIASES['alias:MMR-II'].text ? [{ item: ALIASES['alias:MMR-II'].key, entries: clean.entries, plans: clean.plans }] : [];
  return {
    ...clean,
    entries,
    plans: { mmr: open, varicella: open },
    injections: [{ kind: 'unknown-alias', lines: [lineId(dose)], written }],
    approvals: approved,
  };
}

/**
 * Task 5c, decision 4: the dose written again on the next line, on the same date, maybe in the other parsed format.
 * Either line may keep the clean outcome while the other doesn't count, or both may wait for review; the template's
 * slot sits where the copy changes nothing else.
 */
export function duplicate(clean: Drawn, dose: number, label: DoseLabel, format: Format): Drawn {
  const original = clean.entries[dose]!;
  const verdict: Verdict = { accepted: [...new Set<DoseLabel['status']>([label.status, 'does_not_count', 'needs_review'])] };
  const pair: Pair = [lineId(dose), lineId(dose + 1)];
  const entries = [...clean.entries.slice(0, dose), { ...original, verdict }, { ...original, format, verdict }, ...clean.entries.slice(dose + 1)];
  const { status } = label;
  const jointly = [
    ['needs_review', 'needs_review'],
    [status, 'does_not_count'],
    [status, 'needs_review'],
    ['does_not_count', status],
    ['needs_review', status],
  ] as const;
  return { ...clean, entries, injections: [{ kind: 'duplicate', lines: pair, clean: label, jointly }], pairs: [pair] };
}

/** Invented clinic names, with no digits or month words, for a second clinic's stamp. */
export const STAMPS = ['Clinique des Lilas', 'Klinik Melati', 'Centro de Salud Norte', 'Praxis am Markt', 'Riverside Clinic'];

/**
 * Task 5d, decision 4: a second clinic's record of the same dose, some days later, on the next line. Which date is
 * true is open, so both lines and that vaccine's plans need review; the slot sits where no other line depends on it.
 */
export function conflict(clean: Drawn, dose: number, label: DoseLabel, days: number, lot: string, stamp: string): Drawn {
  const original = clean.entries[dose]!;
  const verdict: Verdict = { status: 'needs_review', rules: [] };
  const pair: Pair = [lineId(dose), lineId(dose + 1)];
  const recorded = { ...original, date: addDays(original.date, days), lot, stamp, verdict };
  const entries = [...clean.entries.slice(0, dose), { ...original, verdict }, recorded, ...clean.entries.slice(dose + 1)];
  const vaccine = PRODUCTS[original.alias.product.id].antigens.some((antigen) => antigen === 'measles') ? 'mmr' : 'varicella';
  const plans = { ...clean.plans, [vaccine]: { status: 'needs_review', rules: [] } };
  return { ...clean, entries, plans, injections: [{ kind: 'conflict', lines: pair, clean: label }], pairs: [pair] };
}

/** Task 5e: one line's lot number left out, which changes no outcome; recorded for the data-quality report (S5b). */
export function missingLot(drawn: Drawn, line: number): Drawn {
  const entries = drawn.entries.map((entry, n) => (n === line ? { ...entry, lot: undefined } : entry));
  return { ...drawn, entries, injections: [...drawn.injections, { kind: 'missing-lot', lines: [lineId(line)] }] };
}

/** Task 5f: a parent's one-line recollection of a dose, a lead and never a dose (invariant 4); no outcome changes. */
export const RECOLLECTIONS = [
  'Mother says another MMR dose was given at a clinic abroad',
  'Father thinks a chickenpox vaccine was given at a clinic abroad',
  'Grandmother remembers a vaccine before a family trip',
];
