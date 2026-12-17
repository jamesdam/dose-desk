import type { LanguageModelMiddleware } from 'ai';
import type { Identity } from '../types.ts';

const REDACTED = '[REDACTED]';
// Step 2 (ADR 0007): an NRIC/FIN shape in any case, with spaces or hyphens between its parts and no word boundary, so
// `IDT0000001A` is caught too. The checksum isn't checked (spec 005, decision 4): over-masking only hides text from the
// model, since code reads the original lines.
const ID_SHAPE = /[STFGM][\s-]*\d{7}[\s-]*[A-Z]/gi;

/** Steps 1 and 2: exact removal of the case's identity values, then of every ID-shaped token. */
export function mask(text: string, { name, id }: Identity): string {
  return [name, id].reduce((masked, value) => masked.replaceAll(value, REDACTED), text).replace(ID_SHAPE, REDACTED);
}

const squeezed = (text: string) => text.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');

/**
 * A string that is itself JSON, such as the model's final answer or a tool call's arguments, can hide a value behind an
 * escape (`L\u0065o`, `Le\no`), so its decoded value is scanned too. Each parse yields a shorter string, so nesting ends.
 */
function decoded(text: string): unknown {
  if (!/^\s*["[{]/.test(text)) return undefined;
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return undefined;
  }
}

/** What a part contributes to the text a reader joins: text and reasoning, and a tool call's arguments. */
function partText(part: unknown): string {
  if (typeof part !== 'object' || part === null || !('type' in part)) return '';
  if ((part.type === 'text' || part.type === 'reasoning') && 'text' in part && typeof part.text === 'string') return part.text;
  if (part.type === 'tool-call' && 'input' in part) return typeof part.input === 'string' ? part.input : JSON.stringify(part.input);
  return '';
}

/**
 * Step 3, the leak scan: strictly wider than step 1. It walks decoded values, every string and key, before anything
 * is serialized, so escaping can't split a value. Each string is compared without case or any non-alphanumeric
 * character against the ID and each name token, found anywhere: `L E O`, `L.E.O.` and `LeoM` all match. A string
 * that is JSON is scanned again once decoded, and so is the joined text of every list of message or response parts.
 * The full name needs no check of its own, since it contains its tokens. Fail-closed: a word that merely contains a
 * name token blocks too (QUESTIONS.md, leak scan).
 */
export function leaks(value: unknown, { name, id }: Identity): boolean {
  const values = [id, ...name.split(/\s+/)].map(squeezed).filter((token) => token !== '');
  const scan = (item: unknown): boolean => {
    if (typeof item === 'string') return values.some((token) => squeezed(item).includes(token)) || scan(decoded(item));
    // A message's or response's parts can each pass alone while their joined text, as a reader joins it, holds a value.
    if (Array.isArray(item)) return item.some(scan) || scan(item.map(partText).join(''));
    if (typeof item === 'object' && item !== null) return Object.entries(item).some(([key, nested]) => scan(key) || scan(nested));
    return false;
  };
  return scan(value);
}

/** Thrown when the leak scan finds an identity value; it names none, so the escalation can't carry it. */
export class IdentityLeak extends Error {
  readonly reason = 'identity_leak';
  constructor(where: 'model request' | 'model response' | 'log line' = 'model request') {
    super(`An identity value was found in a ${where}; it was blocked.`);
  }
}

/** Every string in an outbound request, masked: system prompt, user text, assistant turns and tool results alike. */
function maskedValue(value: unknown, identity: Identity): unknown {
  if (typeof value === 'string') return mask(value, identity);
  if (Array.isArray(value)) return value.map((item) => maskedValue(item, identity));
  if (typeof value === 'object' && value !== null) return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, maskedValue(item, identity)]));
  return value;
}

/**
 * The three blocking steps on every outbound message (ADR 0007), before the request is hashed, replayed, sent or logged.
 * `onBlocked` lets the caller record the block without the request.
 */
export const maskingMiddleware = (identity: Identity, onBlocked: () => void): LanguageModelMiddleware => ({
  specificationVersion: 'v4',
  transformParams: async ({ params }) => {
    const masked = { ...params, prompt: maskedValue(params.prompt, identity) as typeof params.prompt };
    if (leaks({ prompt: masked.prompt, tools: masked.tools }, identity)) {
      onBlocked();
      throw new IdentityLeak();
    }
    return masked;
  },
});
