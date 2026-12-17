import { createRoot } from 'react-dom/client';
import { assess } from './api.ts';
import { Screen } from './screen.tsx';

const DEMO_CASES = ['routine-01', 'hard-01', 'lead-01'];
const caseId = new URLSearchParams(location.search).get('case');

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
  </nav>
);

async function view() {
  if (caseId === null) return <Cases />;
  try {
    return <Screen caseId={caseId} payload={await assess(caseId, [])} />;
  } catch {
    return <p>Case {caseId} could not be assessed. Check the case name, or ask for the run log.</p>;
  }
}

createRoot(document.getElementById('screen')!).render(await view());
