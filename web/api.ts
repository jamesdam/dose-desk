import type { CasePayload, KnowledgeRef, OpsPayload } from '../src/types.ts';

/** No answer came from the server: it is down or the network is. Nothing was sent that it could have acted on. */
export class Unreachable extends Error {}

/** The server answered and refused. */
export class Refused extends Error {
  readonly status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

/** A JSON POST, telling a server that could not be reached from one that refused. */
async function post<Payload>(path: string, body: object, refusal: string): Promise<Payload> {
  const response = await fetch(new URL(path, location.href), {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  }).catch(() => {
    throw new Unreachable('The server could not be reached.');
  });
  if (!response.ok) throw new Refused(refusal, response.status);
  return (await response.json()) as Payload;
}

/** Assesses a case through the API under the answers given (`S1-L4=2025-04-03`), in replay: no model call. */
export const assess = (caseId: string, answers: readonly string[]) =>
  post<CasePayload>(`/api/cases/${encodeURIComponent(caseId)}/assess`, { answers }, `Case ${caseId} could not be assessed.`);

/** An approval as the browser sends it: the server dates it and marks it simulated (spec 009). */
export type Submitted = { readonly item: KnowledgeRef; readonly role: string; readonly basis: string };

/** The operations view's numbers under the approvals given, read by code with no model. */
export const runOps = (approvals: readonly Submitted[]) => post<OpsPayload>('/api/ops', { approvals }, 'The operations view could not be computed.');
