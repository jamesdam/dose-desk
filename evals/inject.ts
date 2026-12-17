import { POLICIES } from '../src/knowledge/policies.ts';
import { ALIASES, PRODUCTS, type Alias } from '../src/knowledge/products.ts';
import type { IsoDate, KnowledgeRef, LineId } from '../src/types.ts';
import type { DoseLabel, Pinned } from './templates.ts';

export type Format = 'dd/mm/yyyy' | 'd Mon yyyy' | 'yyyy-mm-dd' | 'dd.mm.yyyy';

/** A line's ideal outcome for each antigen of the dose it records, citing rules or policies. */
export type Verdict = { readonly status: string; readonly rules: readonly string[] };
/** A plan's ideal status for each antigen of a vaccine. */
export type Plan = { readonly status: string; readonly dose?: 1 | 2; readonly rules: readonly string[] };
type Plans = { readonly mmr: Plan; readonly varicella: Plan };

/** A booklet entry line as it will be written, with its ideal outcome. */
export type Entry = {
  readonly alias: Alias;
  readonly brand: string;
  readonly date: IsoDate;
  readonly format: Format;
  readonly lot: string | undefined;
  readonly verdict: Verdict;
};

export type Injection =
  | {
      readonly kind: 'ambiguous-date';
      readonly lines: readonly [LineId];
      readonly readings: readonly (DoseLabel & { readonly date: IsoDate; readonly withinChildDates: boolean })[];
    }
  | { readonly kind: 'unknown-alias'; readonly lines: readonly [LineId]; readonly written: string };

/** The ideal outcome once a proposed item is approved, when that changes it. */
type Approval = { readonly item: KnowledgeRef; readonly entries: readonly Entry[]; readonly plans: Plans };

/** A case's history, lines and ideal outcome, before names and wording. */
export type Drawn = {
  readonly template: string;
  readonly dob: IsoDate;
  readonly visit: IsoDate;
  readonly entries: readonly Entry[];
  readonly plans: Plans;
  readonly injections: readonly Injection[];
  readonly question: LineId | null;
  readonly approvals: readonly Approval[];
};

export const lineId = (index: number): LineId => `S1-L${index + 3}`;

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
  };
}

const UNSUPPORTED: Verdict = { status: 'unsupported', rules: [POLICIES['unknown-product'].key.id] };
const MISSPELT: Partial<Record<Alias['product']['id'], string>> = { Priorix: 'Prioriks', VARIVAX: 'Varivaks' };

/** The spelling an unknown-alias slot takes on this dose: MMR-II, the proposed alias, on an MMR dose; else a misspelling. */
export function spelling(alias: Alias, proposed: boolean): string | undefined {
  if (proposed) return PRODUCTS[alias.product.id].antigens.some((antigen) => antigen === 'measles') ? ALIASES['alias:MMR-II'].text : undefined;
  return MISSPELT[alias.product.id];
}

/**
 * Task 5b: the dose's brand written as an unknown spelling. Its line is unsupported, and every plan is open, since the
 * slots sit where its content could change each one (templates.ts). The proposed alias MMR-II, once approved, reads as
 * M-M-R II, which holds the same antigens as the true product, so the clean outcome returns.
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
