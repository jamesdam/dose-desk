import { Info } from 'lucide-react';
import type { ReactNode } from 'react';
import { Refused } from './api.ts';
import { Alert, AlertDescription } from './components/ui/alert.tsx';
import { buttonVariants } from './components/ui/button.tsx';
import { cn } from './lib/utils.ts';

/** Where "Skip to approvals" lands: the approvals section, which is on the page whether or not a mapping awaits one. */
const APPROVALS = 'waiting';

/** DESIGN.md: a target at least 40 px tall, at the 15 px body size. */
const NAV_LINK = 'min-h-[40px] px-2.5 text-base';

/** The one navigation of every page, the wordmark home included (spec 013, check 4). */
const Nav = () => (
  <div className="border-b bg-card">
    <nav className="flex flex-wrap items-center gap-x-1 gap-y-1 px-4 py-2" aria-label="Dose Desk">
      <a className="mr-auto rounded-sm text-lg text-primary" href="/">
        <span className="font-semibold">Dose</span> Desk
      </a>
      <a className={cn(buttonVariants({ variant: 'ghost' }), NAV_LINK)} href="/">
        All cases
      </a>
      <a className={cn(buttonVariants({ variant: 'ghost' }), NAV_LINK)} href="?view=ops">
        Operations view
      </a>
    </nav>
  </div>
);

/** A page under the shared navigation. The operations view also gets a skip link, first in tab order, to its approvals. */
export const Page = ({ skipToApprovals = false, children }: { skipToApprovals?: boolean; children: ReactNode }) => (
  <>
    {skipToApprovals && (
      <a
        className="sr-only rounded-md bg-card px-3 py-2 shadow-sm focus:not-sr-only focus:absolute focus:top-2 focus:left-2 focus:z-10"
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

/** A page that could not load: the navigation stays, and the words say whether the server was out of reach, did not know the case, or failed. */
export const Problem = ({ error, notFound, failed }: { error: unknown; notFound?: string; failed: string }) => (
  <Page>
    <main className="mx-auto max-w-6xl px-4 py-10">
      <Alert className="max-w-2xl">
        <Info />
        <AlertDescription className="text-foreground">
          {error instanceof Refused ? (error.status === 404 && notFound !== undefined ? notFound : failed) : 'The server could not be reached; try again.'}
        </AlertDescription>
      </Alert>
    </main>
  </Page>
);
