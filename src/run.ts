import { readFile } from 'node:fs/promises';
import { basename, join } from 'node:path';
import { runLog } from './agent/log.ts';
import { investigate as loop } from './agent/loop.ts';
import { IdentityLeak, mask } from './agent/mask.ts';
import { modelFor, type Settings } from './agent/model.ts';
import { bookletLines } from './data/booklet.ts';
import { readChild } from './data/child.ts';
import { approvalsFrom } from './decide/approvals.ts';
import { decide, type Inputs } from './decide/inputs.ts';
import { verify, type Verified } from './decide/verify.ts';
import type { ApprovalRecord, Assessment, Escalated, Identity } from './types.ts';

async function readIdentity(path: string): Promise<Identity> {
  const identity: unknown = JSON.parse(await readFile(path, 'utf8'));
  const { name, id } = (identity ?? {}) as Record<string, unknown>;
  if (typeof name !== 'string' || typeof id !== 'string' || !name || !id) throw new Error(`${path} must hold a non-empty name and id`);
  return { name, id };
}

/** Reads an approvals file, rejecting it whole if any record is invalid (ADR 0011). */
export async function readApprovals(path: string): Promise<ApprovalRecord[]> {
  const text = await readFile(path, 'utf8');
  let records: unknown;
  try {
    records = JSON.parse(text);
  } catch {
    throw new Error(`${path} is not JSON; it must hold an array of approval records`);
  }
  return approvalsFrom(records);
}

/** Where the model step runs: its mode and model (ADR 0008) and the directory each run's log goes to. */
export type Agent = { readonly settings: Settings; readonly runs: string };

/** The model step: booklet text → masked lines (the child's dates stay with code) → the agent's loop → verified entries. */
async function investigate(caseDir: string, { settings, runs }: Agent): Promise<Verified | Escalated> {
  const lines = bookletLines(await readFile(join(caseDir, 'booklet.txt'), 'utf8'));
  const identity = await readIdentity(join(caseDir, 'identity.json'));
  const maskedLines = lines.map((line) => ({ id: line.id, text: mask(line.text, identity) }));
  const log = runLog(runs, basename(caseDir));
  const model = modelFor(settings, { recordings: join(caseDir, 'recordings'), identity, log });
  // A blocked identity value escalates the case; the error names no value, and the log holds only its reason.
  const outcome = await loop(model, maskedLines, log).catch((error: unknown) => {
    if (error instanceof IdentityLeak) return { kind: 'escalated', reason: 'identity_leak' } as const;
    throw error;
  });
  if (outcome.kind === 'answer') return verify(outcome.final, lines, maskedLines);
  return outcome.reason === 'agent_escalated' ? outcome : { ...outcome, lines: [] };
}

/** Investigates the case, then decides it under the inputs given after the model step. */
export async function runCase(caseDir: string, inputs: Inputs, agent: Agent): Promise<Assessment> {
  const child = await readChild(join(caseDir, 'child.json'));
  const evidence = await investigate(caseDir, agent);
  return evidence.kind === 'verified' ? decide(evidence, child, inputs) : evidence;
}
