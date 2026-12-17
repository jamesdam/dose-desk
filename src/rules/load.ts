import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { ANTIGENS, type BrandTable, type Rule, type Ruleset } from '../domain/types.js';

const RULES_DIR = fileURLToPath(new URL('../../rules/', import.meta.url));

export function loadRuleset(file = 'ncis-2026-10-12.json'): Ruleset {
  const rs = JSON.parse(readFileSync(RULES_DIR + file, 'utf8')) as Ruleset;
  validateRuleset(rs);
  return rs;
}

export function loadBrands(file = 'brands.json'): BrandTable {
  return JSON.parse(readFileSync(RULES_DIR + file, 'utf8')) as BrandTable;
}

/** Fails loudly on a rule without status or citation, so a bad rules file can't load quietly. */
export function validateRuleset(rs: Ruleset): void {
  const ids = new Set<string>();
  for (const r of rs.rules as Rule[]) {
    if (ids.has(r.id)) throw new Error(`Duplicate rule id ${r.id}`);
    ids.add(r.id);
    if (r.status !== 'approved' && r.status !== 'proposed') throw new Error(`Rule ${r.id} has no valid status`);
    if (!r.cite || (r.cite.ref === null && !r.cite.note)) throw new Error(`Rule ${r.id} must cite the NCIS or explain why it can't`);
    if (r.status === 'approved' && r.cite.ref === null) throw new Error(`Rule ${r.id} is approved but cites nothing in the NCIS`);
    if ('antigens' in r && r.antigens.some((a) => !ANTIGENS.includes(a))) throw new Error(`Rule ${r.id} has an unknown antigen`);
    if (r.kind === 'min_interval' && (r.days === undefined) === (r.months === undefined)) throw new Error(`Rule ${r.id} needs exactly one of days or months`);
  }
}
