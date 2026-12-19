import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { basename, join } from 'node:path';
import { runLog, type RunLog } from './agent/log.ts';
import { investigate as loop } from './agent/loop.ts';
import { IdentityLeak, leaks, mask } from './agent/mask.ts';
import { modelFor, type Settings } from './agent/model.ts';
import { bookletLines, readRecollection } from './data/booklet.ts';
import { readChild } from './data/child.ts';
import { approvalsFrom } from './decide/approvals.ts';
import { decide, type Inputs } from './decide/inputs.ts';
import { dosePointers, verify } from './decide/verify.ts';
import { POLICIES } from './knowledge/policies.ts';
import { ALIASES, PRODUCTS } from './knowledge/products.ts';
import { RULES } from './knowledge/rules.ts';
import type { ApprovalRecord, Assessment, Identity } from './types.ts';

export async function readIdentity(path: string): Promise<Identity> {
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

/**
 * Where the model step runs: its mode and model (ADR 0008), the directory each run's log goes to, and where a case's
 * recordings are (spec 012).
 */
export type Agent = { readonly settings: Settings; readonly runs: string; readonly recordingsOf: (caseDir: string) => string };

/** The demo cases keep their recordings beside their booklet. */
export const inCase = (caseDir: string) => join(caseDir, 'recordings');

/** Each source's lines as read and as masked, and whether the masked text still holds an identity value. */
export async function sourcesOf(caseDir: string, booklet: string, identity: Identity) {
  const lines = bookletLines(booklet);
  const maskedLines = lines.map((line) => ({ id: line.id, text: mask(line.text, identity) }));
  const recalled = await readRecollection(caseDir);
  const recollection = { lines: recalled, masked: recalled.map((line) => ({ id: line.id, text: mask(line.text, identity) })) };
  // Masking works line by line, so a value split across lines survives it in fragments. Each source is scanned joined,
  // and so are all sources in prompt order, before line labels are added or any line reaches the model, a tool or a screen.
  const joined = [maskedLines, recollection.masked, [...maskedLines, ...recollection.masked]];
  return { lines, maskedLines, recollection, leaked: joined.some((source) => leaks(source.map((line) => line.text).join('\n'), identity)) };
}

/** The model step: booklet text → masked lines (the child's dates stay with code) → the agent's loop → verified entries. */
async function investigate(caseDir: string, booklet: string, identity: Identity, { settings, recordingsOf }: Agent, log: RunLog) {
  const { lines, maskedLines, recollection, leaked } = await sourcesOf(caseDir, booklet, identity);
  if (leaked) {
    log({ event: 'blocked', reason: 'identity_leak' });
    return { evidence: { kind: 'escalated', reason: 'identity_leak', lines: [] } as const };
  }
  const model = modelFor(settings, { recordings: recordingsOf(caseDir), identity, log });
  // A blocked identity value escalates the case; the error names no value, and the log holds only its reason.
  const outcome = await loop(model, [...maskedLines, ...recollection.masked], log).catch((error: unknown) => {
    if (error instanceof IdentityLeak) return { kind: 'escalated', reason: 'identity_leak' } as const;
    throw error;
  });
  if (outcome.kind !== 'answer') return { evidence: outcome.reason === 'agent_escalated' ? outcome : { ...outcome, lines: [] } };
  const { narrative } = (outcome.final ?? {}) as { narrative?: unknown };
  return { evidence: verify(outcome.final, lines, maskedLines, recollection), ...(typeof narrative === 'string' && { narrative }) };
}

const KNOWLEDGE = [RULES, PRODUCTS, ALIASES, POLICIES].flatMap((table) => Object.values(table).map((item) => item.key));

/** What the log keeps of an assessment: its kind, and each verdict's status or the escalation's reason. */
const summary = (assessment: Assessment) =>
  assessment.kind === 'assessed'
    ? { kind: assessment.kind, verdicts: assessment.verdicts.map(({ line, antigen, status }) => ({ line, antigen, status })) }
    : { kind: assessment.kind, reason: assessment.reason };

/** Investigates the case, then decides it under the inputs given after the model step, logging the run (invariant 11). */
export async function runCase(caseDir: string, inputs: Inputs, agent: Agent): Promise<Assessment> {
  const booklet = await readFile(join(caseDir, 'booklet.txt'), 'utf8');
  const child = await readChild(join(caseDir, 'child.json'));
  const identity = await readIdentity(join(caseDir, 'identity.json'));
  const log = runLog(agent.runs, basename(caseDir), identity);
  const hash = createHash('sha256').update(booklet).digest('hex');
  try {
    log({ event: 'run_started', case: basename(caseDir), booklet: hash, child, ...inputs });
    const { evidence, narrative } = await investigate(caseDir, booklet, identity, agent, log);
    const assessment = evidence.kind === 'verified' ? decide(evidence, child, inputs) : evidence;
    log({ event: 'run_finished', knowledge: KNOWLEDGE, assessment: summary(assessment), ...(narrative !== undefined && { narrative }) });
    return assessment;
  } catch (error) {
    // The run's outcome is logged even when it fails; the error's text stays out, since it could quote a value.
    log({ event: 'run_failed', reason: 'error' });
    throw error;
  }
}

/**
 * Assesses a case with code pointing at every booklet line that may record a dose, and no model: generated cases have no
 * recordings (spec 009, decision 1a). Code reads and decides as it does after the model step.
 */
export async function assessByCode(caseDir: string, inputs: Inputs): Promise<Assessment> {
  const booklet = await readFile(join(caseDir, 'booklet.txt'), 'utf8');
  const { lines, maskedLines, recollection, leaked } = await sourcesOf(caseDir, booklet, await readIdentity(join(caseDir, 'identity.json')));
  // As in the model step: a case whose identity survives masking escalates (ADR 0007).
  if (leaked) return { kind: 'escalated', reason: 'identity_leak', lines: [] };
  const entries = dosePointers(lines).map(({ index }) => ({ source: 'S1', line: index + 1, text: maskedLines[index]!.text }));
  const verified = verify({ entries }, lines, maskedLines, recollection);
  return verified.kind === 'verified' ? decide(verified, await readChild(join(caseDir, 'child.json')), inputs) : verified;
}

/** `assessByCode`, logging the run as `runCase` does (invariant 11): its outcome is logged even when it fails. */
export async function runByCode(caseDir: string, inputs: Inputs, runs: string): Promise<Assessment> {
  const booklet = await readFile(join(caseDir, 'booklet.txt'), 'utf8');
  const child = await readChild(join(caseDir, 'child.json'));
  const log = runLog(runs, basename(caseDir), await readIdentity(join(caseDir, 'identity.json')));
  try {
    log({ event: 'run_started', case: basename(caseDir), booklet: createHash('sha256').update(booklet).digest('hex'), child, ...inputs });
    const assessment = await assessByCode(caseDir, inputs);
    log({ event: 'run_finished', knowledge: KNOWLEDGE, assessment: summary(assessment) });
    return assessment;
  } catch (error) {
    log({ event: 'run_failed', reason: 'error' });
    throw error;
  }
}
