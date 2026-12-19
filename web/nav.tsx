import type { ReactNode } from 'react';

/** Where "Skip to approvals" lands: the approvals section, which is on the page whether or not a mapping awaits one. */
const APPROVALS = 'waiting';

/** The one navigation of every page, the wordmark home included (spec 013, check 4). */
const Nav = () => (
  <nav className="site" aria-label="Dose Desk">
    <a className="wordmark" href="/">
      <b>Dose</b> Desk
    </a>
    <a href="/">All cases</a>
    <a href="?view=ops">Operations view</a>
  </nav>
);

/** A page under the shared navigation. The operations view also gets a skip link, first in tab order, to its approvals. */
export const Page = ({ skipToApprovals = false, children }: { skipToApprovals?: boolean; children: ReactNode }) => (
  <>
    {skipToApprovals && (
      <a
        className="skip"
        href={`#${APPROVALS}`}
        onClick={(event) => {
          event.preventDefault();
          document.getElementById(APPROVALS)?.focus();
        }}
      >
        Skip to approvals
      </a>
    )}
    <Nav />
    {children}
  </>
);
