import { useId, type ReactNode } from 'react';
import type { Alternative, Antigen, ApprovalRecord, Because, CitedItem, KnowledgeRef, LineId, PlanBecause } from '../src/types.ts';
import { Fact, StatusLabel, When } from './fact.tsx';
import { PROPOSED } from './limits.tsx';

/**
 * What marks evidence lines: the rows open, by key, whose lines the screen reads from the payload it shows (so a rerun
 * updates them), and the line chip pointed at.
 */
export type Marking = { readonly open: (row: string, open: boolean) => void; readonly point: (line: LineId | undefined) => void };

const CHILD = { dob: "Child's date of birth", visit: 'Visit date' } as const;
const ref = ({ id, version }: KnowledgeRef) => `${id} v${version}`;

function cited(knowledge: readonly CitedItem[], key: KnowledgeRef) {
  const at = knowledge.findIndex((item) => item.key.id === key.id && item.key.version === key.version);
  if (at < 0) throw new Error(`The payload cites no ${ref(key)}.`);
  return { at, item: knowledge[at]! };
}

function LineChip({ line, marking }: { line: LineId; marking: Marking }) {
  const point = () => marking.point(line);
  const leave = () => marking.point(undefined);
  return (
    <a href={`#${line}`} onMouseEnter={point} onMouseLeave={leave} onFocus={point} onBlur={leave}>
      {line}
    </a>
  );
}

/** A reading a split verdict turns on, described by the outcomes and intervals of its worlds and the rules that judged them. */
function Reading({ alternative, path, rules }: { alternative: Alternative; path: string; rules: readonly KnowledgeRef[] }) {
  const description = useId();
  return (
    <li>
      <span aria-describedby={description}>
        {alternative.dimension.startsWith('date:') ? (
          <When path={`${path}.reading`} value={alternative.reading} />
        ) : (
          <Fact path={`${path}.reading`} value={alternative.reading} />
        )}
      </span>
      <span id={description}>
        :{' '}
        {alternative.outcomes.map((outcome, at) => (
          <span key={outcome}>
            {at > 0 && ', '}
            <StatusLabel path={`${path}.outcomes.${at}`} status={outcome} />
          </span>
        ))}
        {alternative.intervals.map((interval, at) => (
          <span key={`${interval.from} ${interval.days}`}>
            , <span data-path={`${path}.intervals.${at}.days`}>{interval.days}</span> days from{' '}
            <span data-path={`${path}.intervals.${at}.from`}>{interval.from}</span>
          </span>
        ))}
        . Rules: {rules.map(ref).join(', ')}
      </span>
    </li>
  );
}

/** A rule with its version and status; a proposed rule no submitted record pinned says it is not yet approved. */
function Rule({ rule, knowledge, approvals }: { rule: KnowledgeRef; knowledge: readonly CitedItem[]; approvals: readonly ApprovalRecord[] }) {
  const { at, item } = cited(knowledge, rule);
  const pinned = approvals.some(({ item: approved }) => approved.id === rule.id && approved.version === rule.version);
  return (
    <li>
      {ref(rule)}{' '}
      {'status' in item ? <span data-path={`knowledge.${at}.status`}>{item.status === 'proposed' && !pinned ? PROPOSED : item.status}</span> : 'policy'}
    </li>
  );
}

/** The submitted record that pinned a proposed item in force (ADR 0011), not the item's own status. */
function Approval({ approved, approvals }: { approved: KnowledgeRef; approvals: readonly ApprovalRecord[] }) {
  const at = approvals.findIndex(({ item }) => item.id === approved.id && item.version === approved.version);
  if (at < 0) throw new Error(`The payload holds no approval record for ${ref(approved)}.`);
  const record = approvals[at]!;
  return (
    <li>
      <span data-path={`approvals.${at}.item.id`}>{record.item.id}</span> v<span data-path={`approvals.${at}.item.version`}>{record.item.version}</span>:{' '}
      <span data-path={`approvals.${at}.role`}>{record.role}</span>, <When path={`approvals.${at}.date`} value={record.date} />. Simulated approval
    </li>
  );
}

type Props = {
  summary: ReactNode;
  /** The payload path of the verdict or plan row whose `because` this is. */
  path: string;
  knowledge: readonly CitedItem[];
  approvals: readonly ApprovalRecord[];
  /** The row's key, the same across reruns. */
  row: string;
  marking: Marking;
} & (
  | { because: Because; alternatives: readonly Alternative[]; antigens: readonly Antigen[] } // a verdict: its dose's product holds the antigens
  | { because: PlanBecause }
);

/**
 * A row's why-trace (ADR 0011, DESIGN.md "Why"): its `because` as chips, in trace order, each naming the line or rule it
 * came from. Opening it marks the row's lines in the evidence column and scrolls the first into view.
 */
export function Trace(props: Props) {
  const { summary, path, because, knowledge, approvals, row, marking } = props;
  const toggled = (open: boolean) => {
    marking.open(row, open);
    if (open && because.lines[0]) document.getElementById(because.lines[0])?.scrollIntoView({ block: 'nearest' });
  };
  return (
    <details onToggle={(event) => toggled(event.currentTarget.open)}>
      <summary>{summary}</summary>
      <h4>From the record</h4>
      <ul className="chips">
        {because.lines.map((line) => (
          <li key={line}>
            <LineChip line={line} marking={marking} />
          </li>
        ))}
        {'travel' in because &&
          because.travel?.map((line) => (
            <li key={`travel ${line}`}>
              Travel: <LineChip line={line} marking={marking} />
            </li>
          ))}
        {'alternatives' in props &&
          props.alternatives.map((alternative, at) => (
            <Reading
              key={`${alternative.dimension} ${alternative.reading}`}
              alternative={alternative}
              path={`${path}.alternatives.${at}`}
              rules={because.rules}
            />
          ))}
        {'antigens' in props && (
          <li>
            {ref(props.because.alias)} → {ref(props.because.product)} → {props.antigens.join(', ')}
          </li>
        )}
        {because.child?.map((field) => (
          <li key={field}>{CHILD[field]}</li>
        ))}
      </ul>
      <h4>From the rules</h4>
      <ul className="chips">
        {because.rules.map((rule) => (
          <Rule key={ref(rule)} rule={rule} knowledge={knowledge} approvals={approvals} />
        ))}
        {because.answers?.map((answer, at) => (
          <li key={answer.line}>
            Answer: {answer.line} is <When path={`${path}.because.answers.${at}.reading`} value={answer.reading} />
          </li>
        ))}
        {because.approvals?.map((approved) => (
          <Approval key={ref(approved)} approved={approved} approvals={approvals} />
        ))}
      </ul>
    </details>
  );
}
