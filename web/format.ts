import type { CaseStatus, HeldReason, Outcome, Plan, Verdict } from '../src/types.ts';

/** Every status a payload can hold: a verdict's, an unsupported entry's, a plan's, an alternative's outcome, or a case's in the operations view. */
export type Status = Verdict['status'] | Plan['status'] | Outcome | 'unsupported' | CaseStatus;

/** DESIGN.md's status labels: colour never carries meaning alone, so each has an icon and a word. */
export const LABELS: Record<Status, { readonly icon: string; readonly word: string }> = {
  counts: { icon: '✓', word: 'Counts' },
  does_not_count: { icon: '⊘', word: "Doesn't count" },
  needs_review: { icon: '?', word: 'Needs review' },
  unsupported: { icon: '▭', word: 'Not covered' },
  extraneous: { icon: '+', word: 'Extra dose' },
  due: { icon: '→', word: 'Due' },
  complete: { icon: '✓', word: 'Complete' },
  undecided: { icon: '·', word: 'No rule decides' },
  settled: { icon: '✓', word: 'Settled' },
  escalated: { icon: '↑', word: 'Escalated' },
};

// The one place the browser touches a date: it formats an ISO date from the payload and never computes one.
const DATE = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });

const isStatus = (value: string): value is Status => Object.hasOwn(LABELS, value);

/** A payload value as the screen shows it: an ISO date as `3 Apr 2025`, a status as its icon and word, text as written. */
export function shown(value: string): string {
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return DATE.format(new Date(value));
  if (isStatus(value)) return `${LABELS[value].icon} ${LABELS[value].word}`;
  return value;
}

/** Why a case is held, as the operations view and the demo tour word it. */
export const REASONS: Record<Exclude<HeldReason['reason'], 'awaiting_approval'>, string> = {
  entry_unreadable: 'Date not read (escalated)',
  pointer_rejected: 'Entry pointer rejected (escalated)',
  coverage_gap: 'A line was not covered (escalated)',
  identity_leak: 'An identity value survived masking (escalated)',
  step_budget: 'Step budget spent (escalated)',
  answer_unreadable: 'Answer unreadable (escalated)',
  agent_escalated: 'Sent to a person (escalated)',
  too_many_worlds: 'Too many readings to weigh (escalated)',
  outside_child_dates: "A date outside the child's dates (escalated)",
  outside_ncis_ages: 'An age outside the schedule (escalated)',
  possible_same_dose: 'Possible same dose, for a person to confirm',
  unknown_product: 'Unknown product, nothing to approve',
  date_question: 'A date question is open',
};

export const AWAITING = { mapping: 'Product name awaiting approval:', rule: 'Proposed rule awaiting approval:' } as const;

/** A line id in words, for where it stands alone as a citation: `S1-L3` is "Booklet line 3". */
export const lineName = (line: string) => `${line.startsWith('S2') ? "Parent's recollection" : 'Booklet'} line ${line.split('-L')[1]}`;
