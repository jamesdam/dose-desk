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
  /** One line per operations request (spec 009): the cases are read by code, so there is no model call to log. */
  | { readonly event: 'ops_run'; readonly reader: 'code'; readonly approvals: readonly ApprovalRecord[]; readonly cases: number }
  /** Spec 017: what code made of the model's proposal for one line; the outcome holds the model's own words. */
  | { readonly event: 'proposal'; readonly line: LineId; readonly outcome: unknown }
  | { readonly event: 'redacted'; readonly of: string }
  | { readonly event: 'run_finished'; readonly knowledge: readonly KnowledgeRef[]; readonly assessment: unknown; readonly narrative?: string }
  | { readonly event: 'failed'; readonly reason: Failure; readonly mode: Mode; readonly model: string; readonly hash: string; readonly latencyMs: number };

export type RunLog = (event: LogEvent) => void;

/**
 * The values in a line that come from outside code: user input, the case's directory name, model output and text
 * derived from the booklet. Field names, knowledge keys, statuses and fixed reasons are code's own words, so a name
 * token inside one (`ella` in `rubella`) is not a leak.
 */
function outsideValues(event: LogEvent): unknown {
  switch (event.event) {
    // Answers and travel hold only line ids, dates and fixed words, and an approval's other fields are validated
    // ids, a fixed role, a date and a flag: the basis is the only free text a user submits.
    case 'run_started':
      return [event.case, ...event.approvals.map((approval) => approval.basis)];
    case 'model_call':
      return event.request;
    case 'tool_call':
      return [event.tool, event.input, event.output];
    case 'run_finished':
      return event.narrative;
    case 'proposal':
      return event.outcome;
    default:
      return undefined;
  }
}

/** A new log file's path, named for what ran and when, so concurrent runs never share one. */
export function logFile(dir: string, name: string) {
  mkdirSync(dir, { recursive: true });
  return join(dir, `${name}-${new Date().toISOString().replaceAll(':', '-')}-${randomUUID().slice(0, 8)}.jsonl`);
}

/**
 * One JSON-lines file per run, so concurrent runs never share a file. Every value from outside code passes the leak
 * scan before its line is written, since some is free text the user typed: a line that leaks is replaced by a fixed
 * one, and the run stops.
 */
export function runLog(dir: string, caseId: string, identity: Identity): RunLog {
  const file = logFile(dir, caseId);
  const write = (event: LogEvent) => appendFileSync(file, `${JSON.stringify(event)}\n`);
  return (event) => {
    if (!leaks(outsideValues(event), identity)) return write(event);
    write({ event: 'redacted', of: event.event });
    throw new IdentityLeak('log line');
  };
}
