import { isCalendarDate } from '../data/child.ts';
import { ALIASES, PRODUCTS } from '../knowledge/products.ts';
import { RULES } from '../knowledge/rules.ts';
import type { ApprovalRecord, KnowledgeItem, KnowledgeRef } from '../types.ts';

/** Every item a record could name, so an approved or stale item is told apart from an unknown one. */
const ITEMS: readonly KnowledgeItem[] = [...Object.values(RULES), ...Object.values(PRODUCTS), ...Object.values(ALIASES)];

const shown = ({ id, version }: KnowledgeRef) => `${id} v${version}`;

/** Boundary check on submitted approvals (ADR 0011, decision 4): a record that isn't a sign-off of a current proposed item is an error. */
export function approvalsFrom(records: unknown): ApprovalRecord[] {
  if (!Array.isArray(records)) throw new Error('approvals must be a JSON array of { item, role, basis, date, simulated: true }');
  const approved = new Set<string>();
  return records.map((record: unknown): ApprovalRecord => {
    const { item, role, basis, date, simulated } = (record ?? {}) as Record<string, unknown>;
    const { id, version } = (item ?? {}) as Record<string, unknown>;
    if (typeof id !== 'string' || typeof version !== 'number') throw new Error('an approval must name its item as { id, version }');
    const ref = { id, version };
    const current = ITEMS.find((known) => known.key.id === id);
    if (current === undefined) throw new Error(`${shown(ref)} is not in the knowledge base`);
    if (current.status !== 'proposed') throw new Error(`${shown(ref)} is already approved`);
    if (current.key.version !== version) throw new Error(`${shown(ref)} is not the current version, ${shown(current.key)}`);
    if (role !== 'medical lead') throw new Error(`${shown(ref)}: the role must be "medical lead"`);
    if (typeof basis !== 'string' || basis.trim() === '') throw new Error(`${shown(ref)}: the basis is blank`);
    if (!isCalendarDate(date)) throw new Error(`${shown(ref)}: the date must be a real YYYY-MM-DD date`);
    if (simulated !== true) throw new Error(`${shown(ref)}: the record must carry simulated: true`);
    if (approved.has(id)) throw new Error(`${id} is approved twice`);
    approved.add(id);
    return { item: ref, role, basis, date, simulated };
  });
}
