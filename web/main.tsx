import { ArrowRight, ChartColumn, FileText, type LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { assess, runOps } from './api.ts';
import './app.css';
import { Card, CardDescription, CardHeader, CardTitle } from './components/ui/card.tsx';
import { Page, Problem } from './nav.tsx';
import { Ops } from './ops.tsx';
import { Screen } from './screen.tsx';

// The README's three scenes, in its words.
const DEMO_CASES = [
  {
    id: 'routine-01',
    about: "A two-year-old's booklet: each brand maps to its antigens, each dose counts under a cited rule, and the plan names the dose due.",
  },
  { id: 'hard-01', about: 'A booklet date with two readings. Dose Desk asks one question, and code decides the case again with each answer.' },
  { id: 'lead-01', about: "A parent's recollection, shown as a lead, not a dose." },
];
const query = new URLSearchParams(location.search);
const caseId = query.get('case');

/** A card whose title is the link; the link's area stretches over the whole card, so its name stays the title alone. */
const Place = ({ href, icon: Icon, title, children }: { href: string; icon: LucideIcon; title: string; children: ReactNode }) => (
  <Card className="relative h-full gap-3 py-5 transition-colors hover:border-primary/60 hover:bg-accent/40">
    <CardHeader className="px-5">
      <CardTitle className="flex items-center gap-2">
        <Icon className="size-4 text-primary" />
        <a className="font-mono after:absolute after:inset-0 after:rounded-xl" href={href}>
          {title}
        </a>
        <ArrowRight className="ml-auto size-4 text-muted-foreground" />
      </CardTitle>
      <CardDescription className="leading-relaxed">{children}</CardDescription>
    </CardHeader>
  </Card>
);

const Cases = () => (
  <main className="mx-auto max-w-6xl px-4 py-10">
    <h1 className="text-2xl font-semibold tracking-tight">Check an overseas vaccination record</h1>
    <p className="mt-2 max-w-2xl text-muted-foreground">
      Dose Desk reads a child's overseas booklet against Singapore's schedule. Each assessment is a draft for a nurse to check: MMR and varicella only.
    </p>
    <nav className="mt-10 grid gap-10" aria-label="Demo cases">
      <div>
        <p className="mb-3 text-xs font-medium tracking-wider text-muted-foreground uppercase">Demo cases</p>
        <ul className="grid gap-4 md:grid-cols-3">
          {DEMO_CASES.map(({ id, about }) => (
            <li key={id}>
              <Place href={`?case=${id}`} icon={FileText} title={id}>
                {about}
              </Place>
            </li>
          ))}
        </ul>
      </div>
      <div>
        <p className="mb-3 text-xs font-medium tracking-wider text-muted-foreground uppercase">Across clinics</p>
        <div className="md:w-1/3">
          <Place href="?view=ops" icon={ChartColumn} title="Operations view">
            A month of generated cases across 20 clinics: why cases are held, the time they take, and a simulated approval of one brand mapping.
          </Place>
        </div>
      </div>
    </nav>
  </main>
);

async function view() {
  if (query.get('view') === 'ops') {
    try {
      return (
        <Page skipToApprovals>
          <div className="legacy">
            <Ops initial={await runOps([])} />
          </div>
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
  try {
    return (
      <Page>
        <div className="legacy">
          <Screen caseId={caseId} payload={await assess(caseId, [])} />
        </div>
      </Page>
    );
  } catch (error) {
    return (
      <Problem error={error} notFound={`Case ${caseId} is not known. Check the case name.`} failed={`The server could not assess case ${caseId}; try again.`} />
    );
  }
}

createRoot(document.getElementById('screen')!).render(await view());
