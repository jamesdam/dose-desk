import type { CasePayload, KnowledgeRef, OpsPayload } from '../src/types.ts';

/** Assesses a case through the API under the answers given (`S1-L4=2025-04-03`), in replay: no model call. */
export async function assess(caseId: string, answers: readonly string[]): Promise<CasePayload> {
  const response = await fetch(new URL(`/api/cases/${encodeURIComponent(caseId)}/assess`, location.href), {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ answers }),
  });
  if (!response.ok) throw new Error(`Case ${caseId} could not be assessed.`);
  return (await response.json()) as CasePayload;
}

/** An approval as the browser sends it: the server dates it and marks it simulated (spec 009). */
export type Submitted = { readonly item: KnowledgeRef; readonly role: string; readonly basis: string };

/** The operations view's numbers under the approvals given, read by code with no model. */
export async function runOps(approvals: readonly Submitted[]): Promise<OpsPayload> {
  const response = await fetch(new URL('/api/ops', location.href), {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ approvals }),
  });
  if (!response.ok) throw new Error('The operations view could not be computed.');
  return (await response.json()) as OpsPayload;
}
