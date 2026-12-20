import type { Assessment, Escalated, KnowledgeRef } from '../src/types.ts';
import { Info } from 'lucide-react';
import { Alert, AlertDescription } from './components/ui/alert.tsx';
import { StatusLabel } from './fact.tsx';

/** Every way a case can stop before a verdict, in a nurse's words; the code itself is never shown. */
const REASONS: Record<Escalated['reason'], string> = {
  pointer_rejected: "a line the reader pointed at does not match the booklet's words",
  coverage_gap: 'a booklet line that may hold a dose was not read',
  entry_unreadable: "an entry's product or date could not be read",
  identity_leak: 'an identity value was found',
  step_budget: 'the reader ran out of steps',
  answer_unreadable: "the reader's answer could not be read",
  agent_escalated: 'the reader asked for a person',
  too_many_worlds: 'too many readings to weigh at once',
  outside_child_dates: "a date falls outside the child's birth and visit dates",
  // The engine checks the child's age at the visit (spec 003), not when any dose was given.
  outside_ncis_ages: "the child's age at the visit is outside the schedule's range",
};

export const PROPOSED = 'Proposed, not yet approved';
const ref = ({ id, version }: KnowledgeRef) => `${id} v${version}`;

export function Escalation({ assessment }: { assessment: Escalated }) {
  return (
    <Alert className="border-2 border-double border-unsupported/50 bg-unsupported-tint">
      <Info />
      <AlertDescription className="text-foreground">
        <p className="font-medium">
          Not assessed: {REASONS[assessment.reason]}. Lines: {assessment.lines.join(', ') || 'none'}.
        </p>
        {assessment.reason === 'agent_escalated' && (
          // The model's explanation is commentary, never styled as a fact (DESIGN.md "Needs review").
          <p className="text-muted-foreground italic">
            Commentary: <span data-path="assessment.commentary">{assessment.commentary}</span>
          </p>
        )}
      </AlertDescription>
    </Alert>
  );
}

/**
 * What the assessment can't settle alone (DESIGN.md "Limits"): entries it doesn't cover, recollections that are leads,
 * entries that may be one dose, and items waiting for the medical lead. Nothing is listed when there are none.
 */
export function Limits({ assessment }: { assessment: Extract<Assessment, { kind: 'assessed' }> }) {
  const unsupported = assessment.entries.flatMap((entry, at) => ('status' in entry ? [{ entry, at }] : []));
  const { leads = [], proposedLinks = [], awaitingApproval = [] } = assessment;
  if (unsupported.length + leads.length + proposedLinks.length + awaitingApproval.length === 0) return null;
  return (
    <ul
      className="grid list-disc gap-1 rounded-md border bg-muted/40 py-3 ps-8 pe-3 text-sm text-muted-foreground marker:text-border"
      aria-label="Limits of this assessment"
    >
      {unsupported.map(({ entry, at }) => (
        <li key={entry.line}>
          {entry.line}: <StatusLabel path={`assessment.entries.${at}.status`} status={entry.status} />, under {ref(entry.policy)}.
          {entry.awaitingApproval && ` ${ref(entry.awaitingApproval)}: ${PROPOSED}`}
        </li>
      ))}
      {leads.map((line) => (
        <li key={line}>{line}: Lead, not a dose</li>
      ))}
      {proposedLinks.map(([first, second]) => (
        <li key={`${first} ${second}`}>
          {first} and {second}: Possible same dose. A person confirms.
        </li>
      ))}
      {awaitingApproval.map((item) => (
        <li key={ref(item)}>
          {ref(item)}: {PROPOSED}
        </li>
      ))}
    </ul>
  );
}
