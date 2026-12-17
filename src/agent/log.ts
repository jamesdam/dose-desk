import { randomUUID } from 'node:crypto';
import { appendFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import type { Answer, ApprovalRecord, Child, Identity, KnowledgeRef, LineId } from '../types.ts';
import { IdentityLeak, leaks } from './mask.ts';

type Mode = 'replay' | 'record' | 'live';

/** Why a call failed, as a fixed word: the raw error could quote a request, a recording or an endpoint's reply. */
export type Failure = 'missing_recording' | 'bad_recording' | 'endpoint_error' | 'identity_leak' | 'write_failed';

/** Invariant 11. Only masked requests reach a log line; a blocked request or a failed call is logged by its reason alone. */
export type LogEvent =
  | {
      readonly event: 'model_call';
      readonly mode: Mode;
      readonly model: string;
      readonly hash: string;
      readonly latencyMs: number;
      readonly usage: unknown;
      readonly request: unknown;
    }
  | { readonly event: 'blocked'; readonly reason: 'identity_leak' }
  | {
      readonly event: 'run_started';
      readonly case: string;
      /** The booklet's sha256: the log refers to the evidence, it doesn't copy it. */
      readonly booklet: string;
      readonly child: Child;
      readonly answers: readonly Answer[];
      readonly travel: readonly LineId[];
      readonly approvals: readonly ApprovalRecord[];
    }
  | { readonly event: 'tool_call'; readonly tool: string; readonly input: unknown; readonly output?: unknown; readonly error?: 'failed' | 'over_budget' }
  | { readonly event: 'run_failed'; readonly reason: 'error' }
  | { readonly event: 'redacted'; readonly of: string }
  | { readonly event: 'run_finished'; readonly knowledge: readonly KnowledgeRef[]; readonly assessment: unknown; readonly narrative?: string }
  | { readonly event: 'failed'; readonly reason: Failure; readonly mode: Mode; readonly model: string; readonly hash: string; readonly latencyMs: number };

export type RunLog = (event: LogEvent) => void;

/**
 * One JSON-lines file per run, so concurrent runs never share a file. Every line passes the leak scan before it is
 * written, since some carry free text the user typed: a line that leaks is replaced by a fixed one, and the run stops.
 */
export function runLog(dir: string, caseId: string, identity: Identity): RunLog {
  mkdirSync(dir, { recursive: true });
  const file = join(dir, `${caseId}-${new Date().toISOString().replaceAll(':', '-')}-${randomUUID().slice(0, 8)}.jsonl`);
  const write = (event: LogEvent) => appendFileSync(file, `${JSON.stringify(event)}\n`);
  return (event) => {
    if (!leaks(event, identity)) return write(event);
    write({ event: 'redacted', of: event.event });
    throw new IdentityLeak('log line');
  };
}
