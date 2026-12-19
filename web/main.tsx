import { createRoot } from 'react-dom/client';
import { assess, runOps } from './api.ts';
import { Page } from './nav.tsx';
import { Ops } from './ops.tsx';
import { Screen } from './screen.tsx';

const DEMO_CASES = ['routine-01', 'hard-01', 'lead-01'];
const query = new URLSearchParams(location.search);
const caseId = query.get('case');

const Cases = () => (
  <nav aria-label="Demo cases">
    <ul>
      {DEMO_CASES.map((id) => (
        <li key={id}>
          <a href={`?case=${id}`}>{id}</a>
        </li>
      ))}
    </ul>
    <p>
      <a href="?view=ops">Operations view</a>
    </p>
  </nav>
);

async function view() {
  if (query.get('view') === 'ops') {
    try {
      return (
        <Page skipToApprovals>
          <Ops initial={await runOps([])} />
        </Page>
      );
    } catch {
      return <Page>The operations view could not be computed. Ask for the run log.</Page>;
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
        <Screen caseId={caseId} payload={await assess(caseId, [])} />
      </Page>
    );
  } catch {
    return <Page>Case {caseId} could not be assessed. Check the case name, or ask for the run log.</Page>;
  }
}

createRoot(document.getElementById('screen')!).render(await view());
