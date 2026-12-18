import { expect } from 'vitest';
import type { OpsPayload } from '../src/types.ts';
import { day, isDate, LABEL } from './screen-paths.ts';

// Spec 009 check 6 (invariant 2), shared by the operations view's tests: the test's own expectations, apart from the
// screen's formatter.

export const valueAt = (value: unknown, path: string): unknown =>
  path.split('.').reduce<unknown>((at, key) => (at as Record<string, unknown> | undefined)?.[key], value);

/** The test's own expectations, apart from the screen's formatter: a case status adds two labels to the case screen's. */
const OPS_LABEL: Record<string, string> = { ...LABEL, settled: '✓ Settled', escalated: '↑ Escalated' };
const expectedText = (value: unknown) => (isDate(value) ? day(value) : typeof value === 'string' ? (OPS_LABEL[value] ?? value) : String(value));

const textNodes = (root: Node): Text[] => {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const nodes: Text[] = [];
  while (walker.nextNode()) nodes.push(walker.currentNode as Text);
  return nodes;
};

/** Spec 009 check 6: every number, date and case status on screen sits in an element naming its payload path. */
export function expectEveryFactAtItsPath(container: HTMLElement, shownPayload: OpsPayload) {
  const facts = textNodes(container).filter((node) => /\d|Settled|Needs review|Escalated/.test(node.textContent ?? ''));
  expect(facts.length).toBeGreaterThan(100);
  for (const node of facts) {
    const element = node.parentElement?.closest('[data-path]');
    expect(element, `"${node.textContent}" has no payload path`).not.toBeNull();
    const path = element!.getAttribute('data-path')!;
    expect(element!.textContent, path).toBe(expectedText(valueAt(shownPayload, path)));
  }
}
