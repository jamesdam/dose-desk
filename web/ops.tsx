import { useId, useRef, useState, type Ref } from 'react';
import { flushSync } from 'react-dom';
import type { CaseList, KnowledgeRef, OpsPayload, Quality } from '../src/types.ts';
import { Refused, runOps, type Submitted } from './api.ts';
import { Fact, StatusLabel, When } from './fact.tsx';
import { AWAITING, REASONS } from './format.ts';

// Spec 009: the operations view renders the payload only. It counts nothing and computes no date, status or rule; each
// number comes with the case ids it counts (invariant 2).

const READERS: Record<OpsPayload['reader'], string> = {
  code: 'Read by code, no model: every booklet line that may record a dose is taken as an entry. Model recordings of the generated cases are for the evaluation only.',
};

const STATUS_RULE =
  'a case is settled when no verdict and no plan needs review and no possible same dose waits for a person to confirm it; escalated when it was not assessed; held for review otherwise.';

const PROBLEMS: Record<Exclude<keyof Quality, 'case'>, string> = {
  possibleDuplicates: 'Possible duplicate entry',
  possibleConflicts: 'Possible conflicting clinic record',
  missingLot: 'Missing lot number',
  unknownProducts: 'Unknown product name',
  twoReadings: 'Date with two readings',
  unreadDates: 'Date in a format not read',
  leads: 'Parent recollection (a lead, not a dose)',
};

/** A count that opens to the case ids it counts. */
const Cases = ({ path, list }: { path: string; list: CaseList }) => (
  <details>
    <summary>
      <Fact path={`${path}.count`} value={String(list.count)} />
    </summary>
    <ul className="case-ids">
      {list.cases.map((id, index) => (
        <li key={id}>
          <a href={`?case=${id}`}>
            <Fact path={`${path}.cases.${index}`} value={id} />
          </a>
        </li>
      ))}
    </ul>
  </details>
);

const Item = ({ path, item }: { path: string; item: KnowledgeRef }) => (
  <code>
    <Fact path={`${path}.id`} value={item.id} /> v<Fact path={`${path}.version`} value={String(item.version)} />
  </code>
);

function Header({ payload }: { payload: OpsPayload }) {
  return (
    <header className="ops-header">
      <p>
        Operations · <When path="period.from" value={payload.period.from} /> to <When path="period.to" value={payload.period.to} /> ·{' '}
        <Fact path="clinics" value={String(payload.clinics)} /> clinics
      </p>
      <p className="limits">{READERS[payload.reader]}</p>
    </header>
  );
}

function ByClinic({ payload }: { payload: OpsPayload }) {
  const statuses = payload.time.assumptions;
  return (
    <section aria-labelledby="by-clinic">
      <h2 id="by-clinic">Cases by clinic</h2>
      <p>Each number opens the case ids it counts.</p>
      <p>
        An escalated case was not assessed: a person reads the booklet. A settled case has no review outstanding in this assessment; the nurse still checks the
        record.
      </p>
      <table>
        <thead>
          <tr>
            <th scope="col">Clinic</th>
            {statuses.map(({ status }, index) => (
              <th scope="col" key={status}>
                <StatusLabel path={`time.assumptions.${index}.status`} status={status} />
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {payload.byClinic.map((row, at) => (
            <tr key={row.clinic}>
              <th scope="row">
                <Fact path={`byClinic.${at}.clinic`} value={row.clinic} />
              </th>
              {statuses.map(({ status }) => (
                <td key={status}>
                  <Cases path={`byClinic.${at}.${status}`} list={row[status]} />
                </td>
              ))}
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr>
            <th scope="row">All clinics</th>
            {statuses.map(({ status }) => (
              <td key={status}>
                <Cases path={`totals.${status}`} list={payload.totals[status]} />
              </td>
            ))}
          </tr>
        </tfoot>
      </table>
      <p className="assumption">
        <strong>Assumption:</strong> {STATUS_RULE}
      </p>
    </section>
  );
}

function Held({ payload }: { payload: OpsPayload }) {
  return (
    <section aria-labelledby="held">
      <h2 id="held">Why cases are held</h2>
      <p>One case can have several reasons, and a possible duplicate can hold a case on its own, so the reasons can add up to more than the cases held.</p>
      <ol>
        {payload.held.map((held, at) => (
          <li key={at}>
            {held.reason === 'awaiting_approval' ? (
              <>
                {AWAITING[held.kind]} <Item path={`held.${at}.item`} item={held.item} />
              </>
            ) : (
              REASONS[held.reason]
            )}
            <Cases path={`held.${at}`} list={held} />
          </li>
        ))}
      </ol>
    </section>
  );
}

/** A mapping's approval: native controls, and Approve held back, saying why, until a role and a basis are given. */
function ApproveForm({
  item,
  limit: basisLimit,
  pending,
  onApprove,
}: {
  item: KnowledgeRef;
  limit: number;
  pending: boolean;
  onApprove: (approval: Submitted) => void;
}) {
  const [role, setRole] = useState('');
  const [basis, setBasis] = useState('');
  const help = useId();
  const limit = useId();
  const missing = role === '' || basis.trim() === '';
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        onApprove({ item, role, basis });
      }}
    >
      <label>
        Approver role{' '}
        <select value={role} onChange={(event) => setRole(event.target.value)}>
          <option value="">Choose a role</option>
          <option value="medical lead">medical lead</option>
        </select>
      </label>
      <label>
        Basis <textarea value={basis} onChange={(event) => setBasis(event.target.value)} rows={2} maxLength={basisLimit} aria-describedby={limit} />
      </label>
      <span id={limit} className="limits">
        At most <Fact path="basisLimit" value={String(basisLimit)} /> characters
      </span>
      <button type="submit" disabled={missing || pending} aria-describedby={missing ? help : undefined}>
        Approve
      </button>
      {missing && <p id={help}>Give a basis and the approver role to approve.</p>}
    </form>
  );
}

function Waiting({ payload, pending, onApprove }: { payload: OpsPayload; pending: boolean; onApprove: (approval: Submitted) => void }) {
  return (
    <section aria-labelledby="waiting">
      <h2 id="waiting" tabIndex={-1}>
        Waiting for approval
      </h2>
      <ul>
        {payload.awaiting.map((awaiting, at) => (
          <li key={awaiting.item.id}>
            {AWAITING[awaiting.kind]} <Item path={`awaiting.${at}.item`} item={awaiting.item} /> <span className="tag">Proposed, not yet approved</span>
            <Cases path={`awaiting.${at}`} list={awaiting} />
            {/* Only a mapping is approved here; rules stay with the medical lead's review (spec 009). */}
            {awaiting.kind === 'mapping' && <ApproveForm item={awaiting.item} limit={payload.basisLimit} pending={pending} onApprove={onApprove} />}
          </li>
        ))}
      </ul>
    </section>
  );
}

/** The records the server ran with, as it dated them, and the cases they moved. */
function Approved({ payload, heading }: { payload: OpsPayload; heading: Ref<HTMLHeadingElement> }) {
  return (
    <section aria-labelledby="approved">
      <h2 id="approved" ref={heading} tabIndex={-1}>
        Approvals
      </h2>
      <ul>
        {payload.approvals.map((approval, at) => (
          <li key={approval.item.id}>
            <Item path={`approvals.${at}.item`} item={approval.item} /> approved by <Fact path={`approvals.${at}.role`} value={approval.role} /> on{' '}
            <When path={`approvals.${at}.date`} value={approval.date} />: <Fact path={`approvals.${at}.basis`} value={approval.basis} />
            <p className="tag">Simulated approval. Kept on this page only: a reload clears it. No rule or product file changes.</p>
          </li>
        ))}
      </ul>
      <table>
        <caption>Cases the approval changed</caption>
        <thead>
          <tr>
            <th scope="col">Case</th>
            <th scope="col">Clinic</th>
            <th scope="col">Before</th>
            <th scope="col">After the simulated approval</th>
          </tr>
        </thead>
        <tbody>
          {payload.changes.cases.map((change, at) => (
            <tr key={change.case}>
              <td>
                <a href={`?case=${change.case}`}>
                  <Fact path={`changes.cases.${at}.case`} value={change.case} />
                </a>
              </td>
              <td>
                <Fact path={`changes.cases.${at}.clinic`} value={change.clinic} />
              </td>
              <td>
                <StatusLabel path={`changes.cases.${at}.before`} status={change.before} />
              </td>
              <td>
                <StatusLabel path={`changes.cases.${at}.after`} status={change.after} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <p>
        <Fact path="changes.count" value={String(payload.changes.count)} /> cases changed.
      </p>
    </section>
  );
}

function Problems({ payload }: { payload: OpsPayload }) {
  return (
    <section aria-labelledby="problems">
      <h2 id="problems">Record problems</h2>
      <p>A case can have several; not all hold a case.</p>
      <ul>
        {payload.recordProblems.map((problem, at) => (
          <li key={problem.field}>
            {PROBLEMS[problem.field]}
            <Cases path={`recordProblems.${at}`} list={problem} />
          </li>
        ))}
      </ul>
    </section>
  );
}

function Time({ payload }: { payload: OpsPayload }) {
  const { assumptions, total } = payload.time;
  return (
    <section aria-labelledby="time">
      <h2 id="time">Estimated nurse time</h2>
      <ul>
        {assumptions.map((assumption, at) => (
          <li key={assumption.status}>
            <StatusLabel path={`time.assumptions.${at}.status`} status={assumption.status} />:{' '}
            <Fact path={`time.assumptions.${at}.minutes`} value={String(assumption.minutes)} /> minutes a case{' '}
            <span className="tag">Assumption, illustrative</span>
          </li>
        ))}
      </ul>
      <p>
        {total.terms.map((term, at) => (
          <span key={term.status}>
            {at > 0 && ' + '}
            <Fact path={`time.total.terms.${at}.count`} value={String(term.count)} /> ×{' '}
            <Fact path={`time.total.terms.${at}.minutes`} value={String(term.minutes)} />
          </span>
        ))}{' '}
        = <Fact path="time.total.minutes" value={String(total.minutes)} /> minutes <span className="tag">Illustrative: built from the assumptions above</span>
      </p>
    </section>
  );
}

/** What went wrong with an approval, from what the server said: unreachable, over the limit, too large, refused, or failed. */
function whyNotRecorded(error: unknown, basisLimit: number) {
  if (!(error instanceof Refused)) return 'The server could not be reached; try again.';
  if (error.code === 'basis_too_long') return `The basis is over ${basisLimit} characters.`;
  if (error.status === 413) return 'The request was too large.';
  if (error.status === 400) return 'The approval was refused: check that the role is medical lead, and that the basis is filled in and names no patient.';
  return 'The server could not record it; try again.';
}

/** The operations view: what the S5a cases show across the clinics, and the mapping approvals a person makes there. */
export function Ops({ initial }: { initial: OpsPayload }) {
  const [payload, setPayload] = useState(initial);
  // The approvals made on this page, sent whole with each rerun; the server dates them (spec 009, decision 3a).
  const [submitted, setSubmitted] = useState<readonly Submitted[]>([]);
  const [pending, setPending] = useState(false);
  // What to tell the person when the server did not record the approval; nothing changed on the page.
  const [problem, setProblem] = useState('');
  const [announced, setAnnounced] = useState('');
  // The approved mapping's form, and the focus with it, leaves the page; focus goes to the record that replaces it.
  const approvalsHeading = useRef<HTMLHeadingElement>(null);
  const approve = async (approval: Submitted) => {
    setPending(true);
    try {
      const rerun = await runOps([...submitted, approval]);
      flushSync(() => {
        setPayload(rerun);
        setSubmitted([...submitted, approval]);
        setProblem('');
        setAnnounced('Approval recorded, simulated. It is listed under Approvals with the cases it changed.');
      });
      approvalsHeading.current?.focus();
    } catch (error) {
      setProblem(`Nothing changed. ${whyNotRecorded(error, payload.basisLimit)}`);
    } finally {
      setPending(false);
    }
  };
  return (
    <>
      <Header payload={payload} />
      <main className="ops">
        <p>
          <Fact path="waiting" value={String(payload.waiting)} /> cases wait for a person: needs review{' '}
          <Fact path="totals.needs_review.count" value={String(payload.totals.needs_review.count)} />, escalated{' '}
          <Fact path="totals.escalated.count" value={String(payload.totals.escalated.count)} />. Start with escalated.
        </p>
        <ByClinic payload={payload} />
        <Held payload={payload} />
        <Waiting payload={payload} pending={pending} onApprove={(approval) => void approve(approval)} />
        <p role="status">{announced}</p>
        {problem !== '' && <p role="alert">{problem}</p>}
        {payload.approvals[0] !== undefined && <Approved payload={payload} heading={approvalsHeading} />}
        <Problems payload={payload} />
        <Time payload={payload} />
      </main>
    </>
  );
}
