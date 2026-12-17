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
 * Step 3, the leak scan: strictly wider than step 1. A full value is compared without case or any non-alphanumeric
 * character, so `L E O MARCHETTI` matches; each name token is matched as a whole word, so `LEO` alone matches.
 */
export function leaks(text: string, { name, id }: Identity): boolean {
  const words = new Set(text.toLowerCase().split(/[^\p{L}\p{N}]+/u));
  return [name, id].some((value) => squeezed(text).includes(squeezed(value))) || name.split(/\s+/).some((token) => words.has(token.toLowerCase()));
}

/** Thrown when the leak scan finds an identity value; it names none, so the escalation can't carry it. */
export class IdentityLeak extends Error {
  readonly reason = 'identity_leak';
  constructor() {
    super('An identity value was found in an outbound model request; the call was blocked.');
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
export const maskingMiddleware = (identity: Identity, onBlocked: () => void = () => {}): LanguageModelMiddleware => ({
  specificationVersion: 'v4',
  transformParams: async ({ params }) => {
    const masked = { ...params, prompt: maskedValue(params.prompt, identity) as typeof params.prompt };
    if (leaks(JSON.stringify({ prompt: masked.prompt, tools: masked.tools }), identity)) {
      onBlocked();
      throw new IdentityLeak();
    }
    return masked;
  },
});
