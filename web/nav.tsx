import { ClipboardCheck, FlaskConical, Info } from 'lucide-react';
import type { ReactNode } from 'react';
import { Refused } from './api.ts';
import { Alert, AlertDescription } from './components/ui/alert.tsx';
import { buttonVariants } from './components/ui/button.tsx';
import { cn } from './lib/utils.ts';

/** Where "Skip to approvals" lands: the approvals section, which is on the page whether or not a mapping awaits one. */
const APPROVALS = 'waiting';

/** DESIGN.md: a target at least 40 px tall. The current place reads as selected. */
const NAV_LINK = 'h-10 px-3 text-muted-foreground hover:text-foreground aria-[current=page]:bg-muted aria-[current=page]:text-foreground';

/** The one navigation of every page, the wordmark home included (spec 013, check 4). */
function Nav() {
  const query = new URLSearchParams(location.search);
  const here = query.get('view') === 'ops' ? 'ops' : query.get('case') === null ? 'cases' : undefined;
  return (
    <div className="border-b bg-card">
      <nav className="flex h-14 items-center gap-1 px-4 lg:px-6" aria-label="Dose Desk">
        <a className="mr-3 flex h-10 items-center gap-2.5 rounded-md text-[0.9375rem] tracking-tight" href="/">
          <span aria-hidden className="grid size-7 place-items-center rounded-md bg-primary text-primary-foreground shadow-sm">
            <ClipboardCheck className="size-4" strokeWidth={2.25} />
          </span>
          <span>
            <span className="font-semibold">Dose</span> Desk
          </span>
        </a>
        <span aria-hidden className="mr-2 hidden h-5 w-px bg-border sm:block" />
        <a className={cn(buttonVariants({ variant: 'ghost' }), NAV_LINK)} href="/" aria-current={here === 'cases' ? 'page' : undefined}>
          All cases
        </a>
        <a className={cn(buttonVariants({ variant: 'ghost' }), NAV_LINK)} href="?view=ops" aria-current={here === 'ops' ? 'page' : undefined}>
          Operations view
        </a>
        <p className="ml-auto hidden items-center gap-2 rounded-full border bg-background px-2.5 py-1 text-xs text-muted-foreground md:flex">
          <FlaskConical aria-hidden className="size-3.5" />
          Demo · synthetic data
        </p>
      </nav>
    </div>
  );
}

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
    <main className="mx-auto max-w-6xl px-4 py-10 lg:px-6">
      <Alert className="max-w-2xl shadow-card">
        <Info />
        <AlertDescription className="text-foreground">
          {error instanceof Refused ? (error.status === 404 && notFound !== undefined ? notFound : failed) : 'The server could not be reached; try again.'}
        </AlertDescription>
      </Alert>
    </main>
  </Page>
);
