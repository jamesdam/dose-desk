// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, test } from 'vitest';
import { Page } from './nav.tsx';

afterEach(cleanup);

// Spec 013 check 4: every page, error pages included, has the wordmark home and the two other places to go.
test('a page links home from the wordmark, and to the case list and the operations view', () => {
  render(<Page>Case x could not be assessed.</Page>);
  const nav = screen.getByRole('navigation', { name: 'Dose Desk' });
  expect(screen.getByRole('link', { name: /Dose Desk/ }).getAttribute('href')).toBe('/');
  expect(screen.getByRole('link', { name: 'All cases' }).getAttribute('href')).toBe('/');
  expect(screen.getByRole('link', { name: 'Operations view' }).getAttribute('href')).toBe('?view=ops');
  expect(nav.textContent?.match(/Dose Desk/g)).toHaveLength(1);
});

// Spec 013 check 12: on the operations view the first Tab stop is the skip link, ahead of the shared navigation, and
// Enter moves focus to the approvals section whether or not a mapping awaits approval.
test('the first Tab on the operations view reaches "Skip to approvals", and Enter focuses the approvals section', async () => {
  render(
    <Page skipToApprovals>
      <section aria-labelledby="waiting">
        <h2 id="waiting" tabIndex={-1}>
          Waiting for approval
        </h2>
      </section>
    </Page>,
  );
  // Tab order here is document order: nothing in the page sets a positive tabindex.
  const first = document.querySelector('a, button, input, textarea, select, summary, [tabindex="0"]');
  expect(first).toBe(screen.getByRole('link', { name: 'Skip to approvals' }));
  fireEvent.click(screen.getByRole('link', { name: 'Skip to approvals' }));
  expect(document.activeElement).toBe(screen.getByRole('heading', { name: 'Waiting for approval' }));
});

test('a page without approvals has no skip link', () => {
  render(<Page>Nothing here.</Page>);
  expect(screen.queryByRole('link', { name: 'Skip to approvals' })).toBeNull();
});
