import { readFile } from 'node:fs/promises';
import { expect, test } from 'vitest';

// Verification defect B-F4 (DESIGN.md, accessibility): every element that takes keyboard focus shows a 2 px brand ring,
// the case list's links included. The DOM library applies no style, so the rule is read here and seen in the browser.
test('the stylesheet gives every focusable element a visible 2 px brand focus ring', async () => {
  const css = await readFile('web/screen.css', 'utf8');
  expect(css).toMatch(/(^|\n):focus-visible \{\n\s+outline: 2px solid var\(--brand\);\n\s+outline-offset: 2px;\n\}/);
});
