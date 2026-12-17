import type { Identity, Line, ModelRequest } from '../types.ts';

const SYSTEM = [
  'You read the text of a childhood vaccination record. Each line starts with its source and line number.',
  'For every line that records a vaccine dose, return a pointer: {"source": "S1", "line": <number>, "text": <the whole line, exactly as written>}.',
  'Reply with JSON only: {"entries": [<pointers>]}.',
].join('\n');

/** Exact removal of the case's known identity values (ADR 0007, step 1), replaced in place so line ids stay stable. */
function mask(text: string, identity: Identity): string {
  return [identity.name, identity.id].reduce((masked, value) => masked.replaceAll(value, '[REDACTED]'), text);
}

export function buildRequest(lines: readonly Line[], identity: Identity): { request: ModelRequest; maskedLines: Line[] } {
  const maskedLines = lines.map((line) => ({ id: line.id, text: mask(line.text, identity) }));
  const booklet = maskedLines.map((line) => `${line.id}\t${line.text}`).join('\n');
  // Key order is fixed (ADR 0008), so the serialised request is canonical for the replay hash.
  const request: ModelRequest = { model: 'hand-authored', system: SYSTEM, tools: [], messages: [{ role: 'user', content: booklet }] };
  return { request, maskedLines };
}
