import type { CasePayload, KnowledgeRef, OpsPayload } from '../src/types.ts';

/** No answer came from the server: it is down or the network is. Nothing was sent that it could have acted on. */
export class Unreachable extends Error {}

/** The server answered and refused. */
export class Refused extends Error {
  readonly status: number;
  /** The fixed error code of the body, such as `basis_too_long`; empty when the answer was not ours. */
  readonly code: string;
  constructor(status: number, code = '') {
    super(`The server refused with ${status}`);
    this.status = status;
    this.code = code;
  }
}

/** A JSON POST, telling a server that could not be reached from one that refused. */
async function post<Payload>(path: string, body: object): Promise<Payload> {
  const response = await fetch(new URL(path, location.href), {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  }).catch(() => {
    throw new Unreachable();
  });
  if (!response.ok) throw new Refused(response.status, ((await response.json().catch(() => ({}))) as { error?: string }).error);
  return (await response.json()) as Payload;
}

/** Assesses a case through the API under the answers given (`S1-L4=2025-04-03`), in replay: no model call. */
export const assess = (caseId: string, answers: readonly string[]) => post<CasePayload>(`/api/cases/${encodeURIComponent(caseId)}/assess`, { answers });

/** An approval as the browser sends it: the server dates it and marks it simulated (spec 009). */
export type Submitted = { readonly item: KnowledgeRef; readonly role: string; readonly basis: string };

/** The operations view's numbers under the approvals given, read by code with no model. */
export const runOps = (approvals: readonly Submitted[]) => post<OpsPayload>('/api/ops', { approvals });
