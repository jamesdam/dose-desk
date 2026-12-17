import type { Assessment, CasePayload, CitedItem, DimensionId, KnowledgeRef, Line, RecollectionLine } from '../src/types.ts';
import { shown, type Status } from './format.ts';

const LIMITS = 'Draft for a nurse to check. MMR and varicella only. No contraindication screening.';

// Every sourced value is rendered with the payload path it came from (invariant 2), so a test can trace each one back.
const Fact = ({ path, value }: { path: string; value: string }) => <span data-path={path}>{shown(value)}</span>;
const When = ({ path, value }: { path: string; value: string }) => (
  <time dateTime={value} data-path={path}>
    {shown(value)}
  </time>
);
const StatusLabel = ({ path, status }: { path: string; status: Status }) => (
  <span className={`status ${status}`} data-path={path}>
    {shown(status)}
  </span>
);

const DIMENSION = { date: 'The date on', product: 'The product on', rule: 'Whether this rule applies:' } as const;
const described = (dimension: DimensionId) => {
  const [kind, subject] = dimension.split(':') as [keyof typeof DIMENSION, string];
  return `${DIMENSION[kind]} ${subject}`;
};

function Lines({ source, lines }: { source: 'S1' | 'S2'; lines: readonly (Line | RecollectionLine)[] }) {
  return (
    <ol className="lines">
      {lines.map((line, index) => (
        <li key={line.id} id={line.id}>
          <span className="id">{line.id}</span> <code data-path={`sources.${source}.${index}.text`}>{line.text}</code>
        </li>
      ))}
    </ol>
  );
}

function Evidence({ sources }: Pick<CasePayload, 'sources'>) {
  if ('withheld' in sources) return <p>Evidence withheld: an identity value was found.</p>;
  return (
    <>
      <h3>Booklet</h3>
      <Lines source="S1" lines={sources.S1} />
      {sources.S2 && (
        <>
          <h3>Parent's recollection</h3>
          <Lines source="S2" lines={sources.S2} />
        </>
      )}
    </>
  );
}

function Steps({ assessment }: { assessment: Assessment }) {
  if (assessment.kind === 'escalated') return <p>Stopped before any verdict, for a person to check.</p>;
  const splits = [...assessment.verdicts, ...assessment.plan].flatMap((item) => ('splitBy' in item ? item.splitBy : []));
  return (
    <ol>
      <li>Read the booklet: entries {assessment.entries.map((entry) => entry.line).join(', ')}</li>
      {splits.length > 0 && <li>Turns on: {[...new Set(splits)].map(described).join('; ')}</li>}
      {assessment.question && (
        <li>
          Question: <span data-path="assessment.question.text">{assessment.question.text}</span>
        </li>
      )}
    </ol>
  );
}

function Verdicts({ assessment }: { assessment: Extract<Assessment, { kind: 'assessed' }> }) {
  return (
    <table>
      <caption>Doses on the record</caption>
      <thead>
        <tr>
          <th scope="col">Line</th>
          <th scope="col">Product</th>
          <th scope="col">Date as read</th>
          <th scope="col">Status per antigen</th>
        </tr>
      </thead>
      <tbody>
        {assessment.entries.map((entry, index) => (
          <tr key={entry.line}>
            <th scope="row">{entry.line}</th>
            <td>{'product' in entry ? entry.product.id : entry.policy.id}</td>
            <td>
              {entry.readings.map((reading, at) => (
                <span key={reading}>
                  {at > 0 && ' or '}
                  <When path={`assessment.entries.${index}.readings.${at}`} value={reading} />
                </span>
              ))}
            </td>
            <td>
              <ul>
                {'status' in entry && (
                  <li>
                    <StatusLabel path={`assessment.entries.${index}.status`} status={entry.status} />
                  </li>
                )}
                {assessment.verdicts.map(
                  (verdict, at) =>
                    verdict.line === entry.line && (
                      <li key={verdict.antigen}>
                        {verdict.antigen} <StatusLabel path={`assessment.verdicts.${at}.status`} status={verdict.status} />
                      </li>
                    ),
                )}
              </ul>
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** A flag the engine set on a plan row: the rule's id and version, and the wording it was approved with. */
function Flag({ flag, knowledge }: { flag: KnowledgeRef; knowledge: readonly CitedItem[] }) {
  const at = knowledge.findIndex(({ key }) => key.id === flag.id && key.version === flag.version);
  const item = knowledge[at];
  return (
    <span className="flag">
      Flag: {flag.id} v{flag.version}. {item && 'approval' in item && <span data-path={`knowledge.${at}.approval.basis`}>{item.approval.basis}</span>}
    </span>
  );
}

function Plans({ assessment, knowledge }: { assessment: Extract<Assessment, { kind: 'assessed' }>; knowledge: readonly CitedItem[] }) {
  return (
    <table>
      <caption>Catch-up plan</caption>
      <thead>
        <tr>
          <th scope="col">Antigen</th>
          <th scope="col">Status</th>
          <th scope="col">Next dose</th>
          <th scope="col">Earliest</th>
          <th scope="col">Vaccines</th>
        </tr>
      </thead>
      <tbody>
        {assessment.plan.map((plan, index) => (
          <tr key={plan.antigen}>
            <th scope="row">{plan.antigen}</th>
            <td>
              <StatusLabel path={`assessment.plan.${index}.status`} status={plan.status} />
            </td>
            <td>{'dose' in plan && `Dose ${plan.dose}`}</td>
            <td>{'earliest' in plan && <When path={`assessment.plan.${index}.earliest`} value={plan.earliest} />}</td>
            <td>
              {'vaccines' in plan && plan.vaccines.join(', ')}
              {'flags' in plan &&
                plan.flags.map((flag) => (
                  <p key={flag.id}>
                    <Flag flag={flag} knowledge={knowledge} />
                  </p>
                ))}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function Result({ assessment, knowledge }: Pick<CasePayload, 'assessment' | 'knowledge'>) {
  if (assessment.kind === 'escalated')
    return (
      <p>
        Not assessed: <Fact path="assessment.reason" value={assessment.reason} />. Lines: {assessment.lines.join(', ') || 'none'}.
      </p>
    );
  return (
    <>
      <Verdicts assessment={assessment} />
      <Plans assessment={assessment} knowledge={knowledge} />
    </>
  );
}

/** The case screen (DESIGN.md): evidence, steps and assessment, rendered from the payload alone. */
export function Screen({ caseId, payload }: { caseId: string; payload: CasePayload }) {
  return (
    <>
      <header>
        <p className="wordmark">
          <b>Dose</b> Desk
        </p>
        <p>Case {caseId}</p>
        <p className="limits">{LIMITS}</p>
      </header>
      <main className="case">
        <section aria-labelledby="evidence">
          <h2 id="evidence">Evidence</h2>
          <Evidence sources={payload.sources} />
        </section>
        <section aria-labelledby="steps">
          <h2 id="steps">Steps</h2>
          <Steps assessment={payload.assessment} />
        </section>
        <section aria-labelledby="assessment">
          <h2 id="assessment">Assessment</h2>
          <Result assessment={payload.assessment} knowledge={payload.knowledge} />
        </section>
      </main>
    </>
  );
}
