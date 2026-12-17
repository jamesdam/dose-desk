import {
  type Antigen,
  type AntigenPlan,
  type EngineDose,
  type IsoDate,
  type Reason,
  type Rule,
  type Ruleset,
  type Verdict,
  type WorldResult,
} from '../domain/types.js';
import { evaluateWorld } from './engine.js';

/**
 * A dose before ambiguity is resolved: possibly several date readings, and
 * possibly a proposed (unapproved) brand mapping.
 */
export interface CandidateDose {
  id: string;
  readings: IsoDate[];
  antigens: Antigen[];
  /** Set when the brand → antigen mapping is only proposed. */
  proposedMapping?: string;
}

/** One thing we're unsure about. Each option is one way the world could be. */
export type Dimension =
  | { key: string; kind: 'date_reading'; doseId: string; options: IsoDate[] }
  | { key: string; kind: 'proposed_rule'; ruleId: string; options: [false, true] }
  | { key: string; kind: 'proposed_mapping'; doseId: string; product: string; options: [true, false] };

export interface DoseOutcome {
  doseId: string;
  antigen: Antigen;
  verdict: Verdict;
  reasons: Reason[];
  /** Dimension keys whose value alone changes this outcome. Empty unless needs_review. */
  splitBy: string[];
}

export interface PlanOutcome {
  antigen: Antigen;
  status: 'complete' | 'due' | 'needs_review';
  validDoses: number | null;
  required: number;
  /** Latest of the earliest dates across all worlds (the safe date). Null if complete or under review. */
  nextDoseEarliest: IsoDate | null;
  reasons: Reason[];
  splitBy: string[];
}

export interface Assessment {
  rulesetVersion: string;
  worldCount: number;
  dimensions: Dimension[];
  doses: DoseOutcome[];
  plan: PlanOutcome[];
}

export const MAX_WORLDS = 4096;

/**
 * Runs the rules in every world and keeps only what all worlds agree on.
 * Anything they disagree about becomes needs_review, naming what caused the split.
 */
export function assess(input: { dob: IsoDate; asOf: IsoDate; doses: CandidateDose[]; ruleset: Ruleset }): Assessment {
  const { ruleset } = input;
  const approved = ruleset.rules.filter((r) => r.status === 'approved');
  const proposed = ruleset.rules.filter((r) => r.status === 'proposed');

  const dimensions: Dimension[] = [];
  for (const d of [...input.doses].sort((a, b) => a.id.localeCompare(b.id))) {
    if (d.readings.length === 0) throw new Error(`Dose ${d.id} has no date readings; the resolver must escalate it before assessment`);
    if (d.readings.length > 1) dimensions.push({ key: `date:${d.id}`, kind: 'date_reading', doseId: d.id, options: [...d.readings].sort() });
    if (d.proposedMapping)
      dimensions.push({ key: `mapping:${d.id}`, kind: 'proposed_mapping', doseId: d.id, product: d.proposedMapping, options: [true, false] });
  }
  for (const r of proposed) dimensions.push({ key: `rule:${r.id}`, kind: 'proposed_rule', ruleId: r.id, options: [false, true] });

  const worldCount = dimensions.reduce((n, d) => n * d.options.length, 1);
  if (worldCount > MAX_WORLDS) throw new Error(`Too many possible worlds (${worldCount}); escalate the whole case`);

  // Enumerate worlds in a fixed order: the first option of every dimension is world 0.
  const worlds: { choice: number[]; result: WorldResult }[] = [];
  for (let w = 0; w < worldCount; w++) {
    const choice: number[] = [];
    let rest = w;
    for (let i = dimensions.length - 1; i >= 0; i--) {
      const n = dimensions[i]!.options.length;
      choice[i] = rest % n;
      rest = Math.floor(rest / n);
    }
    worlds.push({ choice, result: evaluateWorld(buildWorld(input, dimensions, choice, approved, proposed)) });
  }

  const doseKeys = new Map<string, { doseId: string; antigen: Antigen }>();
  for (const d of input.doses) for (const a of d.antigens) doseKeys.set(`${d.id}|${a}`, { doseId: d.id, antigen: a });

  const doses: DoseOutcome[] = [...doseKeys.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([key, { doseId, antigen }]) => {
      const outcome = (w: WorldResult) => w.doses.find((x) => `${x.doseId}|${x.antigen}` === key);
      const keyOf = (w: WorldResult) => outcome(w)?.verdict ?? 'not_this_antigen';
      const splitBy = splitters(worlds, dimensions, keyOf);
      const first = outcome(worlds[0]!.result);
      if (splitBy.length === 0 && first) return { doseId, antigen, verdict: first.verdict, reasons: first.reasons, splitBy };
      return { doseId, antigen, verdict: 'needs_review', reasons: reviewReasons(splitBy, dimensions), splitBy };
    });

  const plan: PlanOutcome[] = worlds[0]!.result.plan.map((p0) => {
    const planOf = (w: WorldResult) => w.plan.find((p) => p.antigen === p0.antigen)!;
    // Dose counts and completeness must agree; the next date may differ and we take the latest.
    const splitBy = splitters(worlds, dimensions, (w) => `${planOf(w).validDoses}|${planOf(w).complete}`);
    if (splitBy.length) {
      return {
        antigen: p0.antigen,
        status: 'needs_review',
        validDoses: null,
        required: p0.required,
        nextDoseEarliest: null,
        reasons: reviewReasons(splitBy, dimensions),
        splitBy,
      };
    }
    if (p0.complete)
      return {
        antigen: p0.antigen,
        status: 'complete',
        validDoses: p0.validDoses,
        required: p0.required,
        nextDoseEarliest: null,
        reasons: p0.reasons,
        splitBy,
      };
    return latestPlan(
      worlds.map((w) => planOf(w.result)),
      dimensions,
      worlds,
    );
  });

  return { rulesetVersion: `${ruleset.id}.${ruleset.version}`, worldCount, dimensions, doses, plan };
}

function buildWorld(
  input: { dob: IsoDate; asOf: IsoDate; doses: CandidateDose[] },
  dimensions: Dimension[],
  choice: number[],
  approved: Rule[],
  proposed: Rule[],
) {
  const pick = (key: string) => {
    const i = dimensions.findIndex((d) => d.key === key);
    return i < 0 ? undefined : dimensions[i]!.options[choice[i]!];
  };
  const doses: EngineDose[] = input.doses.map((d) => ({
    id: d.id,
    date: (pick(`date:${d.id}`) as IsoDate | undefined) ?? d.readings[0]!,
    antigens: d.proposedMapping && pick(`mapping:${d.id}`) === false ? [] : d.antigens,
  }));
  const rules = [...approved, ...proposed.filter((r) => pick(`rule:${r.id}`) === true)];
  return { dob: input.dob, asOf: input.asOf, doses, rules };
}

/** Dimensions where changing that dimension alone (everything else fixed) changes the outcome. */
function splitters(worlds: { choice: number[]; result: WorldResult }[], dimensions: Dimension[], keyOf: (w: WorldResult) => string): string[] {
  const out: string[] = [];
  dimensions.forEach((dim, i) => {
    const groups = new Map<string, Set<string>>();
    for (const w of worlds) {
      const others = w.choice.filter((_, j) => j !== i).join(',');
      const set = groups.get(others) ?? new Set();
      set.add(keyOf(w.result));
      groups.set(others, set);
    }
    if ([...groups.values()].some((s) => s.size > 1)) out.push(dim.key);
  });
  return out;
}

function reviewReasons(splitBy: string[], dimensions: Dimension[]): Reason[] {
  return splitBy.map((key) => {
    const d = dimensions.find((x) => x.key === key)!;
    switch (d.kind) {
      case 'date_reading':
        return { ruleId: 'NEVER-GUESS', message: `The date of ${d.doseId} can be read as ${d.options.join(' or ')}, and the result depends on which.` };
      case 'proposed_rule':
        return { ruleId: d.ruleId, message: `Depends on proposed rule ${d.ruleId}, which the medical lead has not approved.` };
      case 'proposed_mapping':
        return { ruleId: 'BRAND-MAPPING', message: `Depends on the proposed mapping of "${d.product}" (${d.doseId}), which has not been approved.` };
    }
  });
}

function latestPlan(plans: AntigenPlan[], dimensions: Dimension[], worlds: { choice: number[]; result: WorldResult }[]): PlanOutcome {
  let best = 0;
  plans.forEach((p, i) => {
    if ((p.nextDoseEarliest ?? '') > (plans[best]!.nextDoseEarliest ?? '')) best = i;
  });
  const p = plans[best]!;
  const varied = splitters(worlds, dimensions, (w) => w.plan.find((x) => x.antigen === p.antigen)!.nextDoseEarliest ?? '');
  const reasons = [...p.reasons];
  if (varied.length)
    reasons.push({ ruleId: 'SAFE-DATE', message: `The earliest date differs with ${varied.join(', ')}; showing the latest, which is valid in every case.` });
  return { antigen: p.antigen, status: 'due', validDoses: p.validDoses, required: p.required, nextDoseEarliest: p.nextDoseEarliest, reasons, splitBy: varied };
}
