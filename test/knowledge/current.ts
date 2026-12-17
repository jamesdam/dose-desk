import type { Knowledge } from '../../src/decide/assess.ts';
import { RULES } from '../../src/knowledge/rules.ts';

/** The knowledge base as it stands: the rules table, with no approvals. */
export const CURRENT: Knowledge = { rules: RULES, approvals: [] };
