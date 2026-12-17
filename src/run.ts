import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { buildRequest } from './agent/request.ts';
import { replay } from './agent/replay.ts';
import { bookletLines } from './data/booklet.ts';
import { readChild } from './data/child.ts';
import { approvalsFrom } from './decide/approvals.ts';
import { assess } from './decide/assess.ts';
import { verify } from './decide/verify.ts';
import { RULES } from './knowledge/rules.ts';
import type { ApprovalRecord, Assessment, Identity } from './types.ts';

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

/** Booklet text → masked request (the child's dates stay with code)  → replayed pointers → verified entries → assessment. */
export async function runCase(caseDir: string, approvals: readonly ApprovalRecord[]): Promise<Assessment> {
  const child = await readChild(join(caseDir, 'child.json'));
  const lines = bookletLines(await readFile(join(caseDir, 'booklet.txt'), 'utf8'));
  const { request, maskedLines } = buildRequest(lines, await readIdentity(join(caseDir, 'identity.json')));
  const verified = verify(await replay(request, join(caseDir, 'recordings')), lines, maskedLines);
  return verified.kind === 'verified' ? assess(verified.entries, child, [], { rules: RULES, approvals }) : verified;
}
