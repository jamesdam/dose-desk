import { createRoot } from 'react-dom/client';
import { assess, runOps } from './api.ts';
import './app.css';
import { Page, Problem } from './nav.tsx';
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
