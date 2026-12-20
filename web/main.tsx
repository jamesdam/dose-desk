import { CalendarSearch, ChartColumn, ChevronRight, ListChecks, MessageSquareQuote, type LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { assess, runOps } from './api.ts';
import './app.css';
import { Page, Problem } from './nav.tsx';
import { Ops } from './ops.tsx';
import { Screen } from './screen.tsx';

// The README's three scenes, in its words.
const DEMO_CASES = [
  {
    id: 'routine-01',
    icon: ListChecks,
    about: "A three-year-old's booklet: each brand maps to its antigens, each dose counts under a cited rule, and the plan names the dose due.",
  },
  {
    id: 'hard-01',
    icon: CalendarSearch,
    about: 'A booklet date with two readings. Dose Desk asks one question, and code decides the case again with each answer.',
  },
  { id: 'lead-01', icon: MessageSquareQuote, about: "A parent's recollection, shown as a lead, not a dose." },
];
const query = new URLSearchParams(location.search);
const caseId = query.get('case');

/** A row whose title is the link; the link's area stretches over the whole row, so its name stays the title alone. */
const Place = ({ href, icon: Icon, title, children }: { href: string; icon: LucideIcon; title: string; children: ReactNode }) => (
  <li className="group relative flex items-start gap-4 px-5 py-4 transition-colors hover:bg-muted/50">
    <span aria-hidden className="grid size-9 shrink-0 place-items-center rounded-lg bg-primary/10 text-primary ring-1 ring-primary/15 ring-inset">
      <Icon className="size-[1.125rem]" />
    </span>
    <div className="grid min-w-0 flex-1 gap-1">
      <h3 className="font-semibold tracking-tight">
        <a className="rounded-sm outline-offset-4 after:absolute after:inset-0" href={href}>
          {title}
        </a>
      </h3>
      <p className="max-w-3xl leading-relaxed text-muted-foreground">{children}</p>
    </div>
    <ChevronRight
      aria-hidden
      className="mt-2.5 size-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:text-foreground"
    />
  </li>
);

const SECTION = 'mb-3 text-sm font-semibold tracking-tight';
const LIST = 'divide-y overflow-hidden rounded-xl border bg-card shadow-card';

const Cases = () => (
  <main className="mx-auto max-w-4xl px-4 py-10 lg:px-6 lg:py-14">
    <h1 className="text-2xl font-semibold tracking-tight text-balance lg:text-[1.75rem]">Check an overseas vaccination record</h1>
    <p className="mt-2 max-w-2xl text-[0.9375rem] leading-relaxed text-pretty text-muted-foreground">
      Dose Desk reads a child's overseas booklet against Singapore's schedule. Each assessment is a draft for a nurse to check: MMR and varicella only.
    </p>
    <nav className="mt-10 grid gap-10" aria-label="Demo cases">
      <div>
        <h2 className={SECTION}>Demo cases</h2>
        <ul className={LIST}>
          {DEMO_CASES.map(({ id, icon, about }) => (
            <Place key={id} href={`?case=${id}`} icon={icon} title={id}>
              {about}
            </Place>
          ))}
        </ul>
      </div>
      <div>
        <h2 className={SECTION}>Across clinics</h2>
        <ul className={LIST}>
          <Place href="?view=ops" icon={ChartColumn} title="Operations view">
            A month of generated cases across 20 clinics: why cases are held, the time they take, and simulated approvals of brand names, some proposed by the
            AI model.
          </Place>
        </ul>
      </div>
    </nav>
  </main>
);

async function view() {
  if (query.get('view') === 'ops') {
    try {
      return (
        <Page skipToApprovals>
          <Ops initial={await runOps([])} />
        </Page>
      );
    } catch (error) {
      return <Problem error={error} failed="The server could not compute the operations view; try again." />;
    }
  }
  if (caseId === null)
    return (
      <Page>
        <Cases />
      </Page>
    );
  document.title = `${caseId} · Dose Desk`;
  try {
    return (
      <Page>
        <Screen caseId={caseId} payload={await assess(caseId, [])} />
      </Page>
    );
  } catch (error) {
    return (
      <Problem error={error} notFound={`Case ${caseId} is not known. Check the case name.`} failed={`The server could not assess case ${caseId}; try again.`} />
    );
  }
}

createRoot(document.getElementById('screen')!).render(await view());
