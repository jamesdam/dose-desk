import { expect, test } from 'vitest';
import { buildRequest } from '../../src/agent/request.ts';
import { bookletLines } from '../../src/data/booklet.ts';

const identity = { name: 'Ana Lima', id: 'T7654321B' };
const lines = bookletLines('Child: Ana Lima\nRef T7654321B, Ana Lima\nMMR Priorix 03/04/2025\n');

test('the request carries no identity value, and masking keeps every line in place', () => {
  const { request, maskedLines } = buildRequest(lines, identity);
  const sent = JSON.stringify(request);

  expect(sent).not.toContain(identity.name);
  expect(sent).not.toContain(identity.id);
  expect(maskedLines.map((line) => line.id)).toEqual(lines.map((line) => line.id));
  expect(maskedLines.map((line) => line.text)).toEqual(['Child: [REDACTED]', 'Ref [REDACTED], [REDACTED]', 'MMR Priorix 03/04/2025']);
  expect(Object.keys(request)).toEqual(['model', 'system', 'tools', 'messages']);
});
