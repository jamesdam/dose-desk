import { expect } from 'vitest';
import type { CasePayload } from '../src/types.ts';

// Spec 006 check 4 (invariant 2), shared by the screen tests: the test's own expectations, written out apart from the
// screen's formatter, so a wrong label or date can't pass.

export const valueAt = (payload: CasePayload, path: string): unknown =>
  path.split('.').reduce<unknown>((value, key) => (value as Record<string, unknown> | undefined)?.[key], payload);

/** Dates as the screen formats them, as booklets write them, and as a question words them. */
const DATE_SHAPED =
  /\b\d{1,2} [A-Z][a-z]{2,3} \d{4}\b|\b\d{4}-\d{2}-\d{2}\b|\b\d{1,2}\/\d{1,2}\/\d{2,4}\b|\b\d{1,2} (January|February|March|April|May|June|July|August|September|October|November|December)\b/g;
const STATUS_WORDS = /\b(Counts|Doesn't count|Needs review|Not covered|Extra dose|Due|Complete|No rule decides)\b/g;

const textNodes = (root: Node): Text[] => {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const nodes: Text[] = [];
  while (walker.nextNode()) nodes.push(walker.currentNode as Text);
  return nodes;
};

export const LABEL: Record<string, string> = {
  counts: '✓ Counts',
  does_not_count: "⊘ Doesn't count",
  needs_review: '? Needs review',
  unsupported: '▭ Not covered',
  extraneous: '+ Extra dose',
  due: '→ Due',
  complete: '✓ Complete',
  undecided: '· No rule decides',
};
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export const isDate = (value: unknown): value is string => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value);
export const day = (iso: string) => {
  const [year, month, date] = iso.split('-').map(Number) as [number, number, number];
  return `${date} ${MONTHS[month - 1]} ${year}`;
};
export const expected = (value: string) => (isDate(value) ? day(value) : (LABEL[value] ?? value));

/** Every date-shaped text and status word in the screen sits in an element naming its payload path, showing that value. */
export function expectEveryFactAtItsPath(container: HTMLElement, payload: CasePayload, asked: Readonly<Record<string, CasePayload>> = {}) {
  const facts = textNodes(container).flatMap((node) =>
    [...(node.textContent ?? '').matchAll(DATE_SHAPED), ...(node.textContent ?? '').matchAll(STATUS_WORDS)].map(([fact]) => ({
      fact,
      element: node.parentElement?.closest('[data-path]'),
    })),
  );
  expect(facts.length).toBeGreaterThan(0);
  for (const { fact, element } of facts) {
    expect(element, `"${fact}" has no payload path`).not.toBeNull();
    const path = element!.getAttribute('data-path')!;
    // A question's explanation is kept from the payload it was shown under: `asked.<line>.` names that payload.
    const [, line, rest] = /^asked\.(S\d-L\d+)\.(.*)$/.exec(path) ?? [];
    expect(element!.textContent, path).toBe(expected(valueAt(line ? asked[line]! : payload, rest ?? path) as string));
  }
}
