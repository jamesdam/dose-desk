import { useRef, useState } from 'react';
import type {
  ApprovalRecord,
  Assessment,
  CasePayload,
  Plan,
  PlanBecause,
  Question,
  CitedItem,
  DimensionId,
  KnowledgeRef,
  Line,
  LineId,
  RecollectionLine,
} from '../src/types.ts';
import './case.css';
import { assess, Unreachable } from './api.ts';
import { StatusLabel, When } from './fact.tsx';
import { Escalation, Limits } from './limits.tsx';
import { QuestionForm } from './question.tsx';
import { Trace, type Marking } from './trace.tsx';

const LIMITS = 'Draft for a nurse to check. MMR and varicella only. No contraindication screening.';

const lineOf = (question: Question) => question.dimension.slice('date:'.length) as LineId;

const DIMENSION = { date: 'The date on', product: 'The product on', rule: 'Whether this rule applies:', link: 'Possible same dose:' } as const;
const described = (dimension: DimensionId) => {
  const [kind, subject] = dimension.split(':') as [keyof typeof DIMENSION, string];
  // A link names its two lines (spec 008).
  return `${DIMENSION[kind]} ${subject.split('~').join(' and ')}`;
};

type Marked = ReadonlySet<string>;

function Lines({ source, lines, marked }: { source: 'S1' | 'S2'; lines: readonly (Line | RecollectionLine)[]; marked: Marked }) {
  return (
    <ol className="lines">
      {lines.map((line, index) => (
        <li key={line.id} id={line.id} aria-current={marked.has(line.id) || undefined}>
          <span className="id">{line.id}</span> <code data-path={`sources.${source}.${index}.text`}>{line.text}</code>
        </li>
      ))}
    </ol>
  );
}

function Evidence({ sources, marked }: Pick<CasePayload, 'sources'> & { marked: Marked }) {
  if ('withheld' in sources) return <p>Evidence withheld: an identity value was found.</p>;
  return (
    <>
      <h3>Booklet</h3>
      <Lines source="S1" lines={sources.S1} marked={marked} />
      {sources.S2 && (
        <>
          <h3>Parent's recollection</h3>
          <Lines source="S2" lines={sources.S2} marked={marked} />
        </>
      )}
    </>
  );
}

/** The answers confirmed so far, and each answered question's payload: the one it was shown under, kept for its explanation. */
type Asking = {
  payload: CasePayload;
  answers: ReadonlyMap<LineId, string>;
  asked: ReadonlyMap<LineId, CasePayload>;
  pending: boolean;
  failures: number;
  onConfirm: (line: LineId, answer: string) => void;
  onUndo: (line: LineId) => void;
};

function Steps({ payload, answers, asked, pending, failures, onConfirm, onUndo }: Asking) {
  const { assessment } = payload;
  if (assessment.kind === 'escalated') return <p>Stopped before any verdict, for a person to check.</p>;
  const splits = [...assessment.verdicts, ...assessment.plan].flatMap((item) => ('splitBy' in item ? item.splitBy : []));
  // A question stays while its answer stands, so it can be changed or undone; the latest payload's question, if its line
  // isn't answered yet, comes after them. Each card acts on its own line.
  const current = assessment.question === undefined ? [] : [lineOf(assessment.question)];
  const lines = [...new Set([...asked.keys(), ...current])];
  return (
    <>
      <ol>
        <li>Read the booklet: entries {assessment.entries.map((entry) => entry.line).join(', ')}</li>
        {splits.length > 0 && <li>Turns on: {[...new Set(splits)].map(described).join('; ')}</li>}
      </ol>
      {lines.map((line) => {
        const kept = asked.get(line);
        const question = kept ? (kept.assessment as Extract<Assessment, { kind: 'assessed' }>).question! : assessment.question!;
        return (
          <QuestionForm
            key={line}
            question={question}
            asked={kept ?? payload}
            root={kept ? `asked.${line}.` : ''}
            sent={answers.get(line)}
            pending={pending}
            resets={failures}
            onConfirm={(answer) => onConfirm(line, answer)}
            onUndo={() => onUndo(line)}
          />
        );
      })}
    </>
  );
}

// Row keys that stay the same across reruns, so an open row keeps marking its lines from the payload on screen.
const verdictRow = ({ line, antigen }: { line: string; antigen: string }) => `verdict ${line} ${antigen}`;
const planRow = ({ antigen }: { antigen: string }) => `plan ${antigen}`;

/** The date a nurse's answer settled for a line, from the first verdict on it whose trace names that answer. */
function Confirmed({ assessment, line }: { assessment: Extract<Assessment, { kind: 'assessed' }>; line: LineId }) {
  const [settled] = assessment.verdicts.flatMap(({ because }, at) =>
    (because.answers ?? []).flatMap((answer, a) => (answer.line === line ? [{ path: `assessment.verdicts.${at}.because.answers.${a}.reading`, answer }] : [])),
  );
  return (
    settled && (
      <span className="confirmed">
        {' '}
        Confirmed <When path={settled.path} value={settled.answer.reading} />
      </span>
    )
  );
}

type Rows = Pick<CasePayload, 'knowledge' | 'approvals' | 'child'> & { assessment: Extract<Assessment, { kind: 'assessed' }>; marking: Marking };

function Verdicts({ assessment, knowledge, approvals, child, marking }: Rows) {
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
              <Confirmed assessment={assessment} line={entry.line} />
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
                        <Trace
                          summary={
                            <>
                              {verdict.antigen} <StatusLabel path={`assessment.verdicts.${at}.status`} status={verdict.status} />
                            </>
                          }
                          path={`assessment.verdicts.${at}`}
                          because={verdict.because}
                          alternatives={verdict.status === 'needs_review' ? verdict.alternatives : []}
                          antigens={'antigens' in entry ? entry.antigens : []}
                          knowledge={knowledge}
                          approvals={approvals}
                          child={child}
                          row={verdictRow(verdict)}
                          marking={marking}
                        />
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

/** The proposed rules in a plan row's trace that no submitted approval record pins: its date was checked against them, not decided by them (ADR 0006). */
function proposedIn(because: PlanBecause, knowledge: readonly CitedItem[], approvals: readonly ApprovalRecord[]) {
  return because.rules.flatMap((rule) => {
    const at = knowledge.findIndex(({ key }) => key.id === rule.id && key.version === rule.version);
    const item = knowledge[at];
    const pinned = approvals.some(({ item: approved }) => approved.id === rule.id && approved.version === rule.version);
    return item && 'status' in item && item.status === 'proposed' && !pinned ? [{ at, id: rule.id }] : [];
  });
}

/** R6's flag: a dose 1 of MMRV at 12 to 47 months needs advice and consent (the engine sets it on every row that offers MMRV then). */
const CONSENT_RULE = 'R6';

/** On a row that is not itself a dose 1, what the combined vaccine would also give: the plan's dose 1 rows, named as the payload has them. */
function AlsoDoseOne({ plans }: { plans: readonly Plan[] }) {
  const doseOnes = plans.flatMap((plan) => (plan.status === 'due' && plan.dose === 1 ? [`${plan.antigen} dose 1`] : []));
  return doseOnes.length > 0 && <span className="also"> If MMRV is chosen, it also gives {doseOnes.join(', ')}.</span>;
}

function Plans({ assessment, knowledge, approvals, child, dueRelations, marking }: Rows & Pick<CasePayload, 'dueRelations'>) {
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
              <Trace
                summary={<StatusLabel path={`assessment.plan.${index}.status`} status={plan.status} />}
                path={`assessment.plan.${index}`}
                because={plan.because}
                knowledge={knowledge}
                approvals={approvals}
                child={child}
                row={planRow(plan)}
                marking={marking}
              />
            </td>
            <td>{'dose' in plan && `Dose ${plan.dose}`}</td>
            <td>
              {'earliest' in plan && (
                <>
                  <When path={`assessment.plan.${index}.earliest`} value={plan.earliest} />
                  {dueRelations.map(
                    ({ antigen, relation }, at) =>
                      antigen === plan.antigen && (
                        <p key={antigen} className="relation" data-path={`dueRelations.${at}.relation`}>
                          {relation}
                        </p>
                      ),
                  )}
                  {proposedIn(plan.because, knowledge, approvals).map(({ at, id }) => (
                    <p key={id} className="proposed">
                      <When path={`assessment.plan.${index}.earliest`} value={plan.earliest} /> is the earliest date that works under both readings of proposed
                      rule <span data-path={`knowledge.${at}.key.id`}>{id}</span>. <span data-path={`knowledge.${at}.key.id`}>{id}</span> is awaiting approval.
                    </p>
                  ))}
                </>
              )}
            </td>
            <td>
              {'vaccines' in plan && plan.vaccines.join(', ')}
              {'flags' in plan &&
                plan.flags.map((flag) => (
                  <p key={flag.id}>
                    <Flag flag={flag} knowledge={knowledge} />
                    {flag.id === CONSENT_RULE && plan.dose !== 1 && <AlsoDoseOne plans={assessment.plan} />}
                  </p>
                ))}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** The recollections the plan ignores, each in its own masked wording (none when the evidence is withheld), and what to do about them. */
function Recollections({ leads, sources }: { leads: readonly string[]; sources: CasePayload['sources'] }) {
  const lines = 'withheld' in sources ? [] : (sources.S2 ?? []);
  return (
    <div className="lead-note">
      <p>The plan does not use a parent's recollection. Ask the family for that clinic's record.</p>
      <ul>
        {leads.map((lead) => {
          const at = lines.findIndex(({ id }) => id === lead);
          return (
            <li key={lead}>
              {lead}
              {at >= 0 && (
                <>
                  : <span data-path={`sources.S2.${at}.text`}>{lines[at]!.text}</span>
                </>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function Result({
  assessment,
  knowledge,
  approvals,
  child,
  dueRelations,
  sources,
  marking,
}: Pick<CasePayload, 'assessment' | 'knowledge' | 'approvals' | 'child' | 'dueRelations' | 'sources'> & { marking: Marking }) {
  if (assessment.kind === 'escalated') return <Escalation assessment={assessment} />;
  return (
    <>
      <Limits assessment={assessment} />
      <Verdicts assessment={assessment} knowledge={knowledge} approvals={approvals} child={child} marking={marking} />
      {assessment.leads && <Recollections leads={assessment.leads} sources={sources} />}
      <Plans assessment={assessment} knowledge={knowledge} approvals={approvals} child={child} dueRelations={dueRelations} marking={marking} />
    </>
  );
}

/** The lines an open row marks, read from the assessment on screen. */
function linesOf(assessment: Assessment, open: ReadonlySet<string>): LineId[] {
  if (assessment.kind === 'escalated') return [];
  return [...assessment.verdicts.filter((verdict) => open.has(verdictRow(verdict))), ...assessment.plan.filter((plan) => open.has(planRow(plan)))].flatMap(
    ({ because }) => because.lines,
  );
}

/**
 * The case screen (DESIGN.md): evidence, steps and assessment, rendered from the payload alone. Confirming an answer
 * reruns the case through the API and shows the new payload; the answer sent is kept to show back.
 */
export function Screen({ caseId, payload }: { caseId: string; payload: CasePayload }) {
  // The answers confirmed so far, one per line: a new answer replaces only its own line's, an undo removes it, and every rerun sends them all.
  const [confirmed, setConfirmed] = useState<{
    readonly payload: CasePayload;
    readonly answers: ReadonlyMap<LineId, string>;
    readonly asked: ReadonlyMap<LineId, CasePayload>;
  }>();
  const [rerun, setRerun] = useState<'pending' | 'refused' | 'unreachable'>();
  const [failures, setFailures] = useState(0);
  // One rerun at a time: a second request while one is pending is ignored, so an older response can't land last.
  const pending = useRef(false);
  const shown = confirmed?.payload ?? payload;
  const answers = confirmed?.answers ?? new Map<LineId, string>();
  const asked = confirmed?.asked ?? new Map<LineId, CasePayload>();
  const rerunWith = (line: LineId, next: ReadonlyMap<LineId, string>) => {
    if (pending.current) return;
    pending.current = true;
    setRerun('pending');
    assess(
      caseId,
      [...next].map(([answered, reading]) => `${answered}=${reading}`),
    )
      .then(
        (served) => {
          setConfirmed({ payload: served, answers: next, asked: asked.has(line) ? asked : new Map(asked).set(line, shown) });
          setRerun(undefined);
        },
        // A failed rerun keeps the assessment and answers last confirmed.
        (error: unknown) => {
          setRerun(error instanceof Unreachable ? 'unreachable' : 'refused');
          setFailures((count) => count + 1);
        },
      )
      .finally(() => (pending.current = false));
  };
  const confirm = (line: LineId, answer: string) => rerunWith(line, new Map(answers).set(line, answer));
  const undo = (line: LineId) => {
    const next = new Map(answers);
    next.delete(line);
    rerunWith(line, next);
  };
  // The evidence lines each open row, and the chip pointed at, mark (spec 006 check 7).
  const [open, setOpen] = useState<ReadonlySet<string>>(new Set());
  const [pointed, setPointed] = useState<LineId>();
  const marking: Marking = {
    open: (row, isOpen) =>
      setOpen((current) => {
        const next = new Set(current);
        if (isOpen) next.add(row);
        else next.delete(row);
        return next;
      }),
    point: setPointed,
  };
  const marked = new Set([...linesOf(shown.assessment, open), ...(pointed ? [pointed] : [])]);
  return (
    <>
      <header>
        <p>Case {caseId}</p>
        <p>
          Visit date: <When path="child.visit" value={shown.child.visit} />
        </p>
        <p>
          Date of birth: <When path="child.dob" value={shown.child.dob} />
        </p>
        <p className="limits">{LIMITS}</p>
      </header>
      <main className="case">
        <section aria-labelledby="evidence">
          <h2 id="evidence">Evidence</h2>
          <Evidence sources={shown.sources} marked={marked} />
        </section>
        <section aria-labelledby="steps">
          <h2 id="steps">Steps</h2>
          <Steps payload={shown} answers={answers} asked={asked} pending={rerun === 'pending'} failures={failures} onConfirm={confirm} onUndo={undo} />
          {(rerun === 'refused' || rerun === 'unreachable') && (
            <p role="alert">
              The answer was not saved. {rerun === 'unreachable' ? 'The server could not be reached' : 'The server could not assess it'}; try again.
            </p>
          )}
        </section>
        <section aria-labelledby="assessment">
          <h2 id="assessment">Assessment</h2>
          {shown.reader === 'code' && <p className="limits">Read by code, no model. Excludes the simulated approvals made on the operations page.</p>}
          <Result
            assessment={shown.assessment}
            knowledge={shown.knowledge}
            approvals={shown.approvals}
            child={shown.child}
            dueRelations={shown.dueRelations}
            sources={shown.sources}
            marking={marking}
          />
        </section>
      </main>
    </>
  );
}
