import { createRoot } from 'react-dom/client';
import { assess, runOps } from './api.ts';
import { Ops } from './ops.tsx';
import { Screen } from './screen.tsx';

const DEMO_CASES = ['routine-01', 'hard-01', 'lead-01'];
const query = new URLSearchParams(location.search);
const caseId = query.get('case');

const Cases = () => (
  <nav aria-label="Cases">
    <p className="wordmark">
      <b>Dose</b> Desk
    </p>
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
      return <Ops initial={await runOps([])} />;
    } catch {
      return <p>The operations view could not be computed. Ask for the run log.</p>;
    }
  }
  if (caseId === null) return <Cases />;
  try {
    return <Screen caseId={caseId} payload={await assess(caseId, [])} />;
  } catch {
    return <p>Case {caseId} could not be assessed. Check the case name, or ask for the run log.</p>;
  }
}

createRoot(document.getElementById('screen')!).render(await view());
