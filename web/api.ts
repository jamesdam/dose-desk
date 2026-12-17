import type { CasePayload } from '../src/types.ts';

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
