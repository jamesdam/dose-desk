import type { Rules } from '../knowledge/rules.ts';
import type { Antigen, Child, IsoDate, LineId, Outcome, Plan, RuleRef, Vaccine } from '../types.ts';
import { addPeriod } from './calendar.ts';
import { splitBy, type World } from './worlds.ts';

/** A dose of the antigen in one world, in walk order, with its outcome there. */
export type Walked = { readonly line: LineId; readonly date: IsoDate; readonly outcome: Outcome };

/** A plan before its day is checked and its products chosen. */
export type DueDraft = Omit<Extract<Plan, { status: 'due' }>, 'vaccines' | 'flags'>;
export type Draft = Exclude<Plan, { status: 'due' }> | DueDraft;

type Due = { readonly status: 'due'; readonly dose: 1 | 2; readonly earliest: IsoDate; readonly lines: readonly LineId[] };
/** What one world says comes next for the antigen, and the doses that says it rests on. */
type Step = Due | { readonly status: 'complete' | 'undecided'; readonly lines: readonly LineId[] };

const lineNumber = (line: LineId) => Number(line.slice('S1-L'.length));
const byId = (a: RuleRef, b: RuleRef) => a.id.localeCompare(b.id);

/**
 * The next dose of one antigen (spec 003 check 11). Each world plans from its own counted doses: R1 for dose 1, and for
 * dose 2 the series rule from the baseline (the previous dose with P5 in force, else the dose that counted). When every
 * world agrees on the dose, the latest earliest date is shown, valid in every world; when they disagree (an unsupported
 * entry's content among the readings), the plan is needs_review (ADR 0006).
 */
export function planFor(
  antigen: Antigen,
  worlds: readonly World[],
  walkedIn: (world: World) => readonly Walked[],
  fromPrevious: (world: World) => boolean,
  child: Child,
  rules: Rules,
): Draft {
  const { R1, R2, R3, R4 } = rules;
  const age = (months: number) => addPeriod(child.dob, months, 'months');
  // A plan's age band is the child's age on the visit (QUESTIONS.md, age bands): R3 under 13, R4 from 13.
  const series = !R3.antigens.some((covered) => covered === antigen) ? R2 : child.visit < addPeriod(child.dob, R3.belowAgeYears, 'years') ? R3 : R4;
  const stepIn = (world: World): Step => {
    const doses = walkedIn(world);
    if (doses.some(({ outcome }) => outcome === 'undecided')) return { status: 'undecided', lines: doses.map(({ line }) => line) };
    const counted = doses.filter(({ outcome }) => outcome === 'counts');
    if (counted.length >= 2) return { status: 'complete', lines: counted.map(({ line }) => line) };
    const [first] = counted;
    if (first === undefined) return { status: 'due', dose: 1, earliest: age(R1.doses[0].ageMonths), lines: [] };
    const baseline = fromPrevious(world) ? doses.at(-1)! : first;
    const earliest =
      'intervalMonths' in series ? addPeriod(baseline.date, series.intervalMonths, 'months') : addPeriod(baseline.date, series.minIntervalDays, 'days');
    return { status: 'due', dose: 2, earliest, lines: [...new Set([first.line, baseline.line])] };
  };
  const steps = new Map(worlds.map((world) => [world, stepIn(world)]));
  const all = [...steps.values()];
  const because = (rules: readonly RuleRef[], dimensions: Plan['because']['dimensions']) => ({
    rules: [...rules].sort(byId),
    // The doses each world planned from, and the lines whose date or content splits the plan.
    lines: [
      ...new Set([
        ...all.flatMap((step) => step.lines),
        ...dimensions.flatMap((id) => (id.startsWith('rule:') ? [] : [id.slice(id.indexOf(':') + 1) as LineId])),
      ]),
    ].sort((a, b) => lineNumber(a) - lineNumber(b)),
    child: ['dob', 'visit'] as const,
    dimensions,
  });
  const split = splitBy(worlds, (world) => {
    const step = steps.get(world)!;
    return step.status === 'due' ? `due ${step.dose}` : step.status;
  });
  const due = all.filter((step): step is Due => step.status === 'due');
  if (split.length > 0 || all.some((step) => step.status === 'undecided')) {
    const considered = new Set(all.map((step) => (step.status === 'due' && step.dose === 1 ? R1.key : series.key)));
    return { antigen, status: 'needs_review', splitBy: split, because: because([...considered], split) };
  }
  if (due.length === 0) return { antigen, status: 'complete', because: because([series.key], []) };

  const { dose } = due[0]!;
  const earliest = due
    .map((step) => step.earliest)
    .sort()
    .at(-1)!;
  const moved = splitBy(worlds, (world) => (steps.get(world) as Due).earliest);
  return { antigen, status: 'due', dose, earliest, because: because(dose === 1 ? [R1.key] : [series.key], moved) };
}

/**
 * The vaccines that may give a due dose on the day it is given, and the rules that flag it: MMRV under 13 (R5), and for
 * dose 2 only from 15 months (R5 v2, Q8); R6's consent for dose 1 as MMRV at 12–47 months; R1 for a dose 2 before 15 months.
 */
export function offer(draft: DueDraft, child: Child, { R1, R2, R5, R6 }: Rules): Plan {
  const { dose, earliest } = draft;
  const age = (months: number) => addPeriod(child.dob, months, 'months');
  // The dose is given on the visit, or on its earliest date if that is later: product choice uses the child's age then.
  const given = earliest > child.visit ? earliest : child.visit;
  const underThirteen = given < addPeriod(child.dob, R5.mmrvMaxAgeYears + 1, 'years');
  const mmrv = underThirteen && (dose === 1 || given >= age(R5.mmrvDose2FromAgeMonths));
  const consent = dose === 1 && mmrv && given >= age(R6.fromAgeMonths) && given < age(R6.toAgeMonths + 1);
  // Decision 5: a dose 2 due before R1's 15 months is shown, flagged with R1.
  const early = dose === 2 && earliest < age(R1.doses[1].ageMonths);
  const flags = [...(early ? [R1.key] : []), ...(consent ? [R6.key] : [])];
  const vaccines: Vaccine[] = [R2.antigens.some((covered) => covered === draft.antigen) ? 'MMR' : 'VAR', ...(mmrv ? (['MMRV'] as const) : [])];
  const cited = [...draft.because.rules, ...(early ? [R1.key] : []), R5.key, ...(dose === 1 ? [R6.key] : [])];
  const rules = [...new Map(cited.map((rule) => [rule.id, rule])).values()].sort(byId);
  return { antigen: draft.antigen, status: 'due', dose, earliest, vaccines, flags, because: { ...draft.because, rules } };
}
