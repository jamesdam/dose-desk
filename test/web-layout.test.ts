import { readFile } from 'node:fs/promises';
import { expect, test } from 'vitest';

// Spec 013 checks 8 and 9: the layout rules can only be seen in a browser, so the test holds the rules that make a
// narrow screen readable: the viewport tag, the stacked columns and the wrapping of long unbroken text.
test('the page tells a phone to use its own width', async () => {
  expect(await readFile('web/index.html', 'utf8')).toContain('<meta name="viewport" content="width=device-width, initial-scale=1" />');
});

test('below 48rem the case columns stack, and long unbroken text wraps instead of widening the page', async () => {
  const css = await readFile('web/screen.css', 'utf8');
  expect(css).toMatch(/@media \(max-width: 48rem\) \{[^@]*\.case \{\s*grid-template-columns: 1fr;/);
  expect(css).toMatch(/body \{[^}]*overflow-wrap: break-word;/);
});
