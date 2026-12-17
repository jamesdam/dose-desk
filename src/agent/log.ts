import { randomUUID } from 'node:crypto';
import { appendFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';

type Mode = 'replay' | 'record' | 'live';

/** Invariant 11. Only masked requests reach a log line; a blocked request is logged by its reason alone. */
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
  | { readonly event: 'missing_recording'; readonly mode: 'replay'; readonly model: string; readonly hash: string };

export type RunLog = (event: LogEvent) => void;

/** One JSON-lines file per run, so concurrent runs never share a file. */
export function runLog(dir: string, caseId: string): RunLog {
  mkdirSync(dir, { recursive: true });
  const file = join(dir, `${caseId}-${new Date().toISOString().replaceAll(':', '-')}-${randomUUID().slice(0, 8)}.jsonl`);
  return (event) => appendFileSync(file, `${JSON.stringify(event)}\n`);
}
