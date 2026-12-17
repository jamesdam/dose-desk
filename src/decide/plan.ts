import { POLICIES } from '../knowledge/policies.ts';
import type { Rules } from '../knowledge/rules.ts';
import type { Antigen, Child, DimensionId, IsoDate, LineId, Outcome, Plan, RuleRef, Vaccine } from '../types.ts';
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
/** The lines a dimension is about: none for a rule, both of a link's pair, else its one line. */
const linesOf = (id: DimensionId): LineId[] => (id.startsWith('rule:') ? [] : (id.slice(id.indexOf(':') + 1).split('~') as LineId[]));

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
    lines: [...new Set([...all.flatMap((step) => step.lines), ...dimensions.flatMap(linesOf)])].sort((a, b) => lineNumber(a) - lineNumber(b)),
    child: ['dob', 'visit'] as const,
    dimensions,
  });
  const split = splitBy(worlds, (world) => {
    const step = steps.get(world)!;
    return step.status === 'due' ? `due ${step.dose}` : step.status;
  });
  const due = all.filter((step): step is Due => step.status === 'due');
  if (split.length > 0 || all.some((step) => step.status === 'undecided')) {
    const considered = new Set<RuleRef>(all.map((step) => (step.status === 'due' && step.dose === 1 ? R1.key : series.key)));
    // A link that splits the plan holds it under possible-same-dose (spec 008 decision 2).
    if (split.some((id) => id.startsWith('link:'))) considered.add(POLICIES['possible-same-dose'].key);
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
 * The vaccines that may give each due dose on the day it is given (code review of PR 6, finding 1). MMRV gives every
 * antigen a dose, so a row offers it only under 13 (R5) and only if every antigen is due by that day, a dose 2 from
 * 15 months (R5 v2, Q8); each row offering it carries R6's consent when it gives a dose 1 at 12–47 months. R1 flags a
 * dose 2 due before 15 months (decision 5).
 */
export function offer(drafts: readonly Draft[], child: Child, { R1, R2, R5, R6 }: Rules): Plan[] {
  const age = (months: number) => addPeriod(child.dob, months, 'months');
  // A dose is given on the visit, or on its earliest date if that is later: product choice uses the child's age then.
  const givenOf = ({ earliest }: DueDraft) => (earliest > child.visit ? earliest : child.visit);
  return drafts.map((draft) => {
    if (draft.status !== 'due') return draft;
    const { dose, earliest } = draft;
    const given = givenOf(draft);
    const allowed = (other: Draft) => other.status === 'due' && givenOf(other) <= given && (other.dose === 1 || given >= age(R5.mmrvDose2FromAgeMonths));
    const mmrv = given < addPeriod(child.dob, R5.mmrvMaxAgeYears + 1, 'years') && drafts.every(allowed);
    const consent =
      mmrv && drafts.some((other) => other.status === 'due' && other.dose === 1) && given >= age(R6.fromAgeMonths) && given < age(R6.toAgeMonths + 1);
    const early = dose === 2 && earliest < age(R1.doses[1].ageMonths);
    const flags = [...(early ? [R1.key] : []), ...(consent ? [R6.key] : [])];
    const vaccines: Vaccine[] = [R2.antigens.some((covered) => covered === draft.antigen) ? 'MMR' : 'VAR', ...(mmrv ? (['MMRV'] as const) : [])];
    const cited = [...draft.because.rules, ...(early ? [R1.key] : []), R5.key, ...(dose === 1 || consent ? [R6.key] : [])];
    const rules = [...new Map(cited.map((rule) => [rule.id, rule])).values()].sort(byId);
    return { antigen: draft.antigen, status: 'due', dose, earliest, vaccines, flags, because: { ...draft.because, rules } };
  });
}
