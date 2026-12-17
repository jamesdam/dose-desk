import { addDays, addMonths, ageInYears, daysBetween, maxDate } from '../domain/dates.js';
import {
  ANTIGENS,
  type Antigen,
  type AntigenPlan,
  type DoseAntigenResult,
  type EngineDose,
  type IsoDate,
  type MinIntervalRule,
  type Reason,
  type Rule,
  type WorldResult,
} from '../domain/types.js';

export interface WorldInput {
  dob: IsoDate;
  asOf: IsoDate;
  doses: EngineDose[];
  /** The rules in force in this world: all approved rules plus the proposed ones switched on. */
  rules: Rule[];
}

/**
 * Evaluates one fully specified world: every dose has exactly one date and one
 * antigen list, and every rule is either in force or not. Pure and deterministic.
 */
export function evaluateWorld(input: WorldInput): WorldResult {
  const { dob, asOf, rules } = input;
  for (const d of input.doses) {
    if (d.date < dob || d.date > asOf) throw new Error(`Dose ${d.id} date ${d.date} is outside ${dob}..${asOf}; the resolver must filter impossible readings`);
  }
  const doses = [...input.doses].sort((a, b) => (a.date === b.date ? a.id.localeCompare(b.id) : a.date < b.date ? -1 : 1));
  const grace = rules.find((r) => r.kind === 'grace')?.days ?? 0;
  const graceId = rules.find((r) => r.kind === 'grace')?.id;
  const live = rules.find((r) => r.kind === 'live_spacing');

  const results: DoseAntigenResult[] = [];
  const plan: AntigenPlan[] = [];

  for (const antigen of ANTIGENS) {
    const series = rules.find((r) => r.kind === 'series' && r.antigens.includes(antigen));
    if (!series || series.kind !== 'series') continue;
    let lastValid: IsoDate | null = null;
    let count = 0;

    for (const dose of doses.filter((d) => d.antigens.includes(antigen))) {
      const fails: Reason[] = [];
      const notes: Reason[] = [];

      for (const r of rules) {
        if (r.kind !== 'min_age' || !r.antigens.includes(antigen)) continue;
        const minDate = addMonths(dob, r.months);
        if (dose.date < addDays(minDate, -grace)) fails.push({ ruleId: r.id, message: `Given before age ${r.months} months (${minDate}).` });
        else if (dose.date < minDate && graceId) notes.push({ ruleId: graceId, message: `Within the ${grace}-day grace period for the minimum age.` });
      }

      if (lastValid) {
        const r = intervalRule(rules, antigen, ageInYears(dob, dose.date));
        if (r) {
          const minDate = addInterval(lastValid, r);
          if (dose.date < addDays(minDate, -grace))
            fails.push({
              ruleId: r.id,
              message: `Only ${describeGap(lastValid, dose.date)} after the previous valid ${antigen} dose (${lastValid}); minimum is ${describeInterval(r)}.`,
            });
          else if (dose.date < minDate && graceId) notes.push({ ruleId: graceId, message: `Within the ${grace}-day grace period for the minimum interval.` });
        }
      }

      if (live) {
        // Spacing between *different* live vaccines. Repeat doses of the same product are
        // governed by the min_interval rules (which allow grace); doses of unknown products don't count as live.
        const clash = doses.find(
          (e) => e.id !== dose.id && e.antigens.length > 0 && !sameProduct(e, dose) && e.date < dose.date && daysBetween(e.date, dose.date) < live.days,
        );
        if (clash)
          fails.push({
            ruleId: live.id,
            message: `Live vaccine ${clash.id} was given ${daysBetween(clash.date, dose.date)} days earlier, not on the same day; minimum gap is ${live.days} days.`,
          });
      }

      if (fails.length) {
        results.push({ doseId: dose.id, antigen, verdict: 'does_not_count', reasons: fails });
      } else {
        count += 1;
        lastValid = dose.date;
        results.push({
          doseId: dose.id,
          antigen,
          verdict: 'counts',
          reasons: [{ ruleId: series.id, message: `Valid ${antigen} dose ${count} of ${series.doses}.` }, ...notes],
        });
      }
    }

    plan.push(planFor(antigen, series.id, series.doses, count, lastValid, input, doses));
  }

  return { doses: results, plan };
}

function planFor(
  antigen: Antigen,
  seriesId: string,
  required: number,
  count: number,
  lastValid: IsoDate | null,
  input: WorldInput,
  doses: EngineDose[],
): AntigenPlan {
  if (count >= required) {
    return {
      antigen,
      validDoses: count,
      required,
      complete: true,
      nextDoseEarliest: null,
      reasons: [{ ruleId: seriesId, message: `${count} valid doses; series complete.` }],
    };
  }
  // Planning never uses the grace period: grace forgives past doses, it doesn't schedule new ones.
  const reasons: Reason[] = [{ ruleId: seriesId, message: `${count} of ${required} valid doses.` }];
  let earliest = input.asOf;
  for (const r of input.rules) {
    if (r.kind === 'min_age' && r.antigens.includes(antigen)) {
      const d = addMonths(input.dob, r.months);
      if (d > earliest) {
        earliest = d;
        reasons.push({ ruleId: r.id, message: `Not before age ${r.months} months (${d}).` });
      }
    }
  }
  if (lastValid) {
    // The interval rule depends on age at the new dose; recheck once in case the date crosses an age band.
    for (let i = 0; i < 2; i++) {
      const r = intervalRule(input.rules, antigen, ageInYears(input.dob, earliest));
      if (!r) break;
      const d = addInterval(lastValid, r);
      if (d > earliest) {
        earliest = d;
        reasons.push({ ruleId: r.id, message: `${describeInterval(r)} after the last valid dose (${lastValid}).` });
      }
    }
  }
  const live = input.rules.find((r) => r.kind === 'live_spacing');
  const liveDoses = doses.filter((d) => d.antigens.length > 0);
  if (live && liveDoses.length) {
    const last = liveDoses.reduce((a, b) => (a.date >= b.date ? a : b));
    const d = addDays(last.date, live.days);
    if (last.date !== earliest && d > earliest) {
      earliest = maxDate(earliest, d);
      reasons.push({ ruleId: live.id, message: `${live.days} days after the last live vaccine (${last.date}), unless given the same day.` });
    }
  }
  return { antigen, validDoses: count, required, complete: false, nextDoseEarliest: earliest, reasons };
}

function intervalRule(rules: Rule[], antigen: Antigen, ageYears: number): MinIntervalRule | undefined {
  return rules.find(
    (r): r is MinIntervalRule =>
      r.kind === 'min_interval' &&
      r.antigens.includes(antigen) &&
      (r.ageFromYears === undefined || ageYears >= r.ageFromYears) &&
      (r.ageBelowYears === undefined || ageYears < r.ageBelowYears),
  );
}

function addInterval(from: IsoDate, r: MinIntervalRule): IsoDate {
  return r.months !== undefined ? addMonths(from, r.months) : addDays(from, r.days ?? 0);
}

function describeInterval(r: MinIntervalRule): string {
  return r.months !== undefined ? `${r.months} months` : `${r.days} days`;
}

function sameProduct(a: EngineDose, b: EngineDose): boolean {
  return a.antigens.length === b.antigens.length && a.antigens.every((x) => b.antigens.includes(x));
}

function describeGap(a: IsoDate, b: IsoDate): string {
  return `${daysBetween(a, b)} days`;
}
