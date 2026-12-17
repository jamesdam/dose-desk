import { ALIASES, type Alias } from '../src/knowledge/products.ts';
import type { IsoDate, LineId } from '../src/types.ts';
import type { DoseLabel, Pinned, PlanLabel } from './templates.ts';

export type Format = 'dd/mm/yyyy' | 'd Mon yyyy' | 'yyyy-mm-dd' | 'dd.mm.yyyy';

/** A line's ideal outcome for each antigen of the dose it records. */
export type Verdict = { readonly status: string; readonly rules: readonly string[] };

/** A booklet entry line as it will be written, with its ideal outcome. */
export type Entry = {
  readonly alias: Alias;
  readonly brand: string;
  readonly date: IsoDate;
  readonly format: Format;
  readonly lot: string | undefined;
  readonly verdict: Verdict;
};

export type Injection = {
  readonly kind: 'ambiguous-date';
  readonly lines: readonly [LineId];
  readonly readings: readonly (DoseLabel & { readonly date: IsoDate; readonly withinChildDates: boolean })[];
};

/** A case's history, lines and ideal outcome, before names and wording. */
export type Drawn = {
  readonly template: string;
  readonly dob: IsoDate;
  readonly visit: IsoDate;
  readonly entries: readonly Entry[];
  readonly plans: { readonly mmr: PlanLabel; readonly varicella: PlanLabel };
  readonly injections: readonly Injection[];
  readonly question: LineId | null;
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
  };
}
