import {
  Building2,
  CalendarDays,
  ChevronDown,
  ChevronRight,
  CircleAlert,
  CircleCheck,
  Clock,
  FlaskConical,
  Inbox,
  Info,
  LoaderCircle,
  Stamp,
  Bot,
  BookOpen,
} from 'lucide-react';
import { Fragment, useId, useRef, useState, type ReactNode, type Ref } from 'react';
import { flushSync } from 'react-dom';
import type { ProposalView, CaseList, CaseStatus, KnowledgeEntry, KnowledgeRef, OpsPayload, Quality } from '../src/types.ts';
import { Refused, runOps, type Submitted } from './api.ts';
import { Alert, AlertDescription } from './components/ui/alert.tsx';
import { Badge } from './components/ui/badge.tsx';
import { Button } from './components/ui/button.tsx';
import { Label } from './components/ui/label.tsx';
import { Table, TableBody, TableCaption, TableCell, TableFooter, TableHead, TableHeader, TableRow } from './components/ui/table.tsx';
import { Textarea } from './components/ui/textarea.tsx';
import { Fact, StatusLabel, StatusWord, When } from './fact.tsx';
import { AWAITING, REASONS } from './format.ts';
import { cn } from './lib/utils.ts';

// Spec 009: the operations view renders the payload only. It counts nothing and computes no date, status or rule; each
// number comes with the case ids it counts (invariant 2).

const READERS: Record<OpsPayload['reader'], string> = {
  code: 'Assessed by the rules alone, without the AI model: every booklet line that may record a dose is taken as an entry. The AI model reads these cases only for the evaluation.',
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

const PANEL = 'min-w-0 rounded-xl border bg-card p-3 sm:p-4 text-card-foreground shadow-card md:p-6';
const TITLE = 'text-base font-semibold tracking-tight';
const NOTE = 'text-[0.8125rem] leading-relaxed text-muted-foreground';
const TAG = 'border-dashed border-input font-normal text-muted-foreground';
const CARD = 'grid content-start gap-2 rounded-xl border bg-card p-4 shadow-card md:p-5';
const VALUE = 'text-3xl font-semibold tracking-tight tabular-nums';
const UNIT = 'text-[0.8125rem] font-normal tracking-normal text-muted-foreground';
// shadcn/ui's Table in a bordered frame, its column heads a muted band, as on the case screen.
const FRAME = 'mt-4 overflow-hidden rounded-lg border';
const HEADS =
  '[&_thead_tr]:bg-muted/50 [&_thead_th]:h-9 [&_thead_th]:text-xs [&_thead_th]:font-medium [&_thead_th]:text-muted-foreground [&_thead_th]:align-middle [&_td]:px-3 [&_th]:px-3 max-sm:[&_td]:px-2 max-sm:[&_th]:px-2';

/** A case status as DESIGN.md's badge: colour, border style, icon and word together. */
const StatusBadge = ({ path, status }: { path: string; status: CaseStatus }) => <StatusLabel path={path} status={status} />;

/** A titled section of the view, as a card; its heading names the region. */
function Panel({
  id,
  title,
  heading,
  className,
  children,
}: {
  id: string;
  title: string;
  heading?: Ref<HTMLHeadingElement>;
  className?: string;
  children: ReactNode;
}) {
  return (
    <section aria-labelledby={id} className={cn(PANEL, className)}>
      <h2 id={id} ref={heading} tabIndex={heading === undefined ? undefined : -1} className={TITLE}>
        {title}
      </h2>
      {children}
    </section>
  );
}

/** A count that opens to the case ids it counts; what it counts, if given, sits in the summary with it. */
const Cases = ({ path, list, children }: { path: string; list: CaseList; children?: ReactNode }) => (
  <details className="group">
    <summary className="flex cursor-pointer list-none flex-wrap items-center gap-x-2 gap-y-1.5 rounded-sm [&::-webkit-details-marker]:hidden">
      <ChevronRight aria-hidden className="size-3.5 shrink-0 text-muted-foreground transition-transform group-open:rotate-90" />
      {children}
      <span className="font-medium tabular-nums">
        <Fact path={`${path}.count`} value={String(list.count)} />
      </span>
    </summary>
    <ul className="mt-2 flex max-w-md flex-wrap gap-1.5 whitespace-normal">
      {list.cases.map((id, index) => (
        <li key={id}>
          <a
            className="inline-block rounded-md border bg-background px-1.5 py-0.5 font-mono text-xs whitespace-nowrap text-primary hover:bg-accent"
            href={`?case=${id}`}
          >
            <Fact path={`${path}.cases.${index}`} value={id} />
          </a>
        </li>
      ))}
    </ul>
  </details>
);

const Item = ({ path, item }: { path: string; item: KnowledgeRef }) => (
  <code className="rounded-md bg-muted px-1.5 py-0.5 font-mono text-[0.8125rem] ring-1 ring-border ring-inset">
    <Fact path={`${path}.id`} value={item.id} /> v<Fact path={`${path}.version`} value={String(item.version)} />
  </code>
);

function Header({ payload }: { payload: OpsPayload }) {
  return (
    <header className="mx-auto max-w-6xl px-4 pt-8 pb-6 lg:px-6 lg:pt-10">
      <h1 className="text-2xl font-semibold tracking-tight lg:text-[1.75rem]">Operations</h1>
      <p className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-[0.9375rem] text-muted-foreground">
        <span className="flex items-center gap-1.5">
          <CalendarDays aria-hidden className="size-4" />
          <When path="period.from" value={payload.period.from} /> to <When path="period.to" value={payload.period.to} />
        </span>
        <span aria-hidden>·</span>
        <span className="flex items-center gap-1.5">
          <Building2 aria-hidden className="size-4" />
          <Fact path="clinics" value={String(payload.clinics)} /> clinics
        </span>
      </p>
      <p className="mt-3 flex max-w-3xl gap-2 text-[0.8125rem] leading-relaxed text-muted-foreground">
        <Info aria-hidden className="mt-0.5 size-3.5 shrink-0" />
        <span>{READERS[payload.reader]}</span>
      </p>
    </header>
  );
}

/** The served totals by status, and the served estimate of nurse time, as stat cards. */
function Summary({ payload }: { payload: OpsPayload }) {
  return (
    <div className="grid grid-cols-2 gap-3 md:gap-4 lg:grid-cols-4">
      {payload.time.assumptions.map(({ status }, index) => (
        <div key={status} className={CARD}>
          <StatusWord path={`time.assumptions.${index}.status`} status={status} className="text-[0.8125rem]" />
          <div className={VALUE}>
            <Fact path={`totals.${status}.count`} value={String(payload.totals[status].count)} />
            <span className={cn(UNIT, 'ml-1.5')}>cases</span>
          </div>
        </div>
      ))}
      <div className={CARD}>
        <div className="flex items-center gap-1.5 text-[0.8125rem] font-medium text-primary">
          <Clock aria-hidden className="size-3.5" /> Estimated nurse time
        </div>
        <div className={VALUE}>
          <span className={UNIT}>about</span> <Fact path="time.total.hours" value={String(payload.time.total.hours)} /> <span className={UNIT}>hours</span>
        </div>
        <Badge variant="outline" className={TAG}>
          assumption, illustrative
        </Badge>
      </div>
    </div>
  );
}

function ByClinic({ payload }: { payload: OpsPayload }) {
  const statuses = payload.time.assumptions;
  return (
    <Panel id="by-clinic" title="Cases by clinic">
      <p className={cn(NOTE, 'mt-1')}>Each number opens the case ids it counts.</p>
      <p className={cn(NOTE, 'mt-1 max-w-3xl')}>
        An escalated case was not assessed: a person reads the booklet. A settled case has no review outstanding in this assessment; the nurse still checks the
        record.
      </p>
      {/* Fixed columns, so opening a count does not shift the others. */}
      <div className={FRAME}>
        <Table className={cn('table-fixed tabular-nums [&_td]:align-top [&_tbody_th]:align-top [&_tfoot_th]:align-top', HEADS)}>
          <TableHeader>
            <TableRow className="hover:bg-transparent">
              <TableHead scope="col" className="w-20 md:w-40">
                Clinic
              </TableHead>
              {statuses.map(({ status }, index) => (
                <TableHead scope="col" key={status}>
                  {/* At 390 px the three labels wrap inside their columns rather than scroll the table sideways. */}
                  <StatusWord path={`time.assumptions.${index}.status`} status={status} className="whitespace-normal" />
                </TableHead>
              ))}
            </TableRow>
          </TableHeader>
          <TableBody>
            {payload.byClinic.map((row, at) => (
              <TableRow key={row.clinic}>
                <TableHead scope="row" className="h-auto py-2.5 font-mono text-[0.8125rem] font-normal text-muted-foreground">
                  <Fact path={`byClinic.${at}.clinic`} value={row.clinic} />
                </TableHead>
                {statuses.map(({ status }) => (
                  <TableCell key={status} className="py-2.5">
                    <Cases path={`byClinic.${at}.${status}`} list={row[status]} />
                  </TableCell>
                ))}
              </TableRow>
            ))}
          </TableBody>
          <TableFooter>
            <TableRow>
              <TableHead scope="row" className="h-auto py-2.5">
                All clinics
              </TableHead>
              {statuses.map(({ status }) => (
                <TableCell key={status}>
                  <Cases path={`totals.${status}`} list={payload.totals[status]} />
                </TableCell>
              ))}
            </TableRow>
          </TableFooter>
        </Table>
      </div>
      <p className={cn(NOTE, 'mt-4 max-w-3xl')}>
        <strong className="font-medium text-foreground">Assumption:</strong> {STATUS_RULE}
      </p>
    </Panel>
  );
}

/** Why the served held reason at `at` holds its cases, in words. */
const Reason = ({ held, at }: { held: OpsPayload['held'][number]; at: number }) =>
  held.reason === 'awaiting_approval' ? (
    <>
      {AWAITING[held.kind]} <Item path={`held.${at}.item`} item={held.item} />
    </>
  ) : (
    REASONS[held.reason]
  );

/** Where to start: escalated cases first, as they were not assessed; otherwise the reason served first, which holds the most cases. */
function Advice({ payload }: { payload: OpsPayload }) {
  if (payload.totals.escalated.count > 0) return ' Start with escalated.';
  const [top] = payload.held;
  return (
    top && (
      <>
        {' '}
        Start with: <Reason held={top} at={0} />.
      </>
    )
  );
}

function Held({ payload }: { payload: OpsPayload }) {
  return (
    <Panel id="held" title="Why cases are held">
      <p className={cn(NOTE, 'mt-1')}>
        One case can have several reasons, and a possible duplicate can hold a case on its own, so the reasons can add up to more than the cases held.
      </p>
      <ol className="mt-5 grid gap-4">
        {payload.held.map((held, at) => (
          <li key={at}>
            <Cases path={`held.${at}`} list={held}>
              <span className="min-w-0 flex-1 text-sm">
                <Reason held={held} at={at} />
              </span>
              {/* The bar is the served count over the served cases waiting: a picture of two served numbers, not a count. */}
              <span aria-hidden className="order-last ml-5.5 block h-1.5 basis-full overflow-hidden rounded-full bg-muted">
                <span className="block h-full rounded-full bg-primary" style={{ width: `${(held.count / payload.waiting) * 100}%` }} />
              </span>
            </Cases>
          </li>
        ))}
      </ol>
      <p className={cn(NOTE, 'mt-4')}>
        Each bar is the reason's share of the <Fact path="waiting" value={String(payload.waiting)} /> cases waiting.
      </p>
    </Panel>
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
  const roleField = useId();
  const basisField = useId();
  const help = useId();
  const limit = useId();
  const missing = role === '' || basis.trim() === '';
  return (
    <form
      className="mt-4 grid gap-4 border-t pt-4"
      onSubmit={(event) => {
        event.preventDefault();
        onApprove({ item, role, basis });
      }}
    >
      <div className="grid gap-2">
        <Label htmlFor={roleField}>Approver role</Label>
        <div className="relative">
          <select
            id={roleField}
            value={role}
            onChange={(event) => setRole(event.target.value)}
            className="h-10 w-full appearance-none rounded-md border border-input bg-card pr-9 pl-3 text-sm shadow-xs outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/20"
          >
            <option value="">Choose a role</option>
            <option value="medical lead">medical lead</option>
          </select>
          <ChevronDown aria-hidden className="pointer-events-none absolute top-1/2 right-3 size-4 -translate-y-1/2 text-muted-foreground" />
        </div>
      </div>
      <div className="grid gap-2">
        <Label htmlFor={basisField}>Basis</Label>
        <Textarea
          id={basisField}
          value={basis}
          onChange={(event) => setBasis(event.target.value)}
          rows={2}
          maxLength={basisLimit}
          aria-describedby={limit}
          className="bg-card"
        />
        <span id={limit} className="text-xs text-muted-foreground">
          At most <Fact path="basisLimit" value={String(basisLimit)} /> characters
        </span>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" size="lg" disabled={missing || pending} aria-describedby={missing ? help : undefined}>
          {pending ? (
            <>
              <LoaderCircle aria-hidden className="animate-spin" /> Approving…
            </>
          ) : (
            'Approve'
          )}
        </Button>
        {missing && (
          <p id={help} className={NOTE}>
            Give a basis and the approver role to approve.
          </p>
        )}
      </div>
    </form>
  );
}

function Waiting({
  payload,
  pending,
  onApprove,
  children,
}: {
  payload: OpsPayload;
  pending: boolean;
  onApprove: (approval: Submitted) => void;
  children: ReactNode;
}) {
  return (
    <section aria-labelledby="waiting" className={PANEL}>
      <h2 id="waiting" tabIndex={-1} className={cn(TITLE, 'flex items-center gap-2')}>
        <span aria-hidden className="grid size-7 place-items-center rounded-md bg-primary/10 text-primary ring-1 ring-primary/15 ring-inset">
          <Stamp className="size-4" />
        </span>
        Waiting for approval
      </h2>
      <ul className="mt-4 grid gap-4">
        {payload.awaiting.map((awaiting, at) => (
          <li key={awaiting.item.id} className="rounded-lg border bg-background/60 p-4">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-sm text-muted-foreground">{AWAITING[awaiting.kind]}</span> <Item path={`awaiting.${at}.item`} item={awaiting.item} />{' '}
              <Badge variant="outline" className={TAG}>
                Proposed, not yet approved
              </Badge>
            </div>
            {awaiting.proposal && <ModelProposal path={`awaiting.${at}.proposal`} proposal={awaiting.proposal} />}
            {awaiting.kind === 'rule' && <RuleProposal payload={payload} item={awaiting.item} />}
            <div className="mt-3 text-sm">
              <Cases path={`awaiting.${at}`} list={awaiting}>
                <span className="text-muted-foreground">Cases it holds</span>
              </Cases>
            </div>
            {/* Only a mapping is approved here; rules stay with the medical lead's review (spec 009). */}
            {awaiting.kind === 'mapping' ? (
              <ApproveForm item={awaiting.item} limit={payload.basisLimit} pending={pending} onApprove={onApprove} />
            ) : (
              <p className={cn(NOTE, 'mt-3')}>A proposed rule waits for the medical lead's review; it cannot be approved on this demo screen.</p>
            )}
          </li>
        ))}
      </ul>
      {children}
    </section>
  );
}

/** What the schedule is silent on and what the proposed rule would decide (spec 018), from the knowledge list. */
function RuleProposal({ payload, item }: { payload: OpsPayload; item: KnowledgeRef }) {
  const at = payload.knowledge.findIndex((entry) => entry.item.id === item.id);
  const rule = payload.knowledge[at]!;
  return (
    <div className="mt-3 grid gap-2 rounded-md border bg-muted/40 p-3 text-sm">
      <p>
        <Fact path={`knowledge.${at}.note`} value={rule.note} />
      </p>
      <p>
        <span className="text-muted-foreground">Would decide: </span>
        <Fact path={`knowledge.${at}.proposes`} value={rule.proposes!} />
      </p>
      <Cites path={`knowledge.${at}`} entry={rule} label="Precedent" />
    </div>
  );
}

const Cites = ({ path, entry, label }: { path: string; entry: KnowledgeEntry; label: string }) =>
  entry.cites[0] !== undefined && (
    <p className={NOTE}>
      {label}{' '}
      {entry.cites.map((ref, at) => (
        <Fragment key={ref}>
          {at > 0 && ', '}
          <Fact path={`${path}.cites.${at}`} value={ref} />
        </Fragment>
      ))}
      , quoted in docs/ncis-extract.md
    </p>
  );

/** What the model said when it proposed the name (spec 017): what it reads as, why, and one line it read. */
const ModelProposal = ({ path, proposal }: { path: string; proposal: ProposalView }) => (
  <div className="mt-3 grid gap-2 rounded-md border border-primary/20 bg-primary/[0.03] p-3 text-sm">
    <p className="flex items-center gap-1.5 text-xs font-medium text-primary">
      <Bot aria-hidden className="size-3.5" />
      Proposed by the AI model
    </p>
    <p>
      Reads as <Fact path={`${path}.product`} value={proposal.product} /> (
      {proposal.antigens.map((antigen, at) => (
        <Fragment key={antigen}>
          {at > 0 && ', '}
          <Fact path={`${path}.antigens.${at}`} value={antigen} />
        </Fragment>
      ))}
      )
    </p>
    <p className="text-muted-foreground">
      <Fact path={`${path}.reason`} value={proposal.reason} />
    </p>
    <p className={NOTE}>
      Proposed from <Fact path={`${path}.lines`} value={String(proposal.lines)} /> booklet lines, for example{' '}
      <code className="rounded bg-muted px-1 py-0.5 font-mono text-xs">
        <Fact path={`${path}.evidence.0.text`} value={proposal.evidence[0]!.text} />
      </code>{' '}
      (<Fact path={`${path}.evidence.0.case`} value={proposal.evidence[0]!.case} />)
    </p>
  </div>
);

const KINDS: Record<KnowledgeEntry['kind'], string> = {
  rule: 'Schedule rules',
  product: 'Products, from their labels',
  name: 'Product names written in booklets',
  policy: 'Policies: when to ask or hold',
};

/** An item's standing: approved, approved on this page by a simulated record, proposed (by whom), or a policy. */
function Standing({ payload, entry }: { payload: OpsPayload; entry: KnowledgeEntry }) {
  if (entry.status === 'policy') return <span className="text-muted-foreground">Policy</span>;
  if (entry.status === 'approved') return <Badge variant="outline">Approved</Badge>;
  const pinned = payload.approvals.some(({ item }) => item.id === entry.item.id && item.version === entry.item.version);
  if (pinned) return <Badge variant="outline">Approved here, simulated</Badge>;
  return (
    <Badge variant="outline" className={TAG}>
      {entry.by === 'model' ? (
        <>
          <Bot aria-hidden className="size-3" /> Proposed by the AI model
        </>
      ) : (
        'Proposed'
      )}
    </Badge>
  );
}

/** Every rule, product, name and policy the engine reads (spec 018): what each rests on, and what a proposed one holds. */
function Knowledge({ payload }: { payload: OpsPayload }) {
  const kinds = [...new Set(payload.knowledge.map(({ kind }) => kind))];
  return (
    <Panel id="knowledge" title="Knowledge">
      <p className={cn(NOTE, 'mt-1 flex items-start gap-1.5')}>
        <BookOpen aria-hidden className="mt-0.5 size-3.5 shrink-0" />
        Everything the engine decides by, at the version in force. An approved item decides; a proposed one only holds the cases it could change, until the
        medical lead approves it.
      </p>
      <div className="mt-4 overflow-x-auto rounded-lg border">
        <Table className={HEADS}>
          <TableHeader>
            <TableRow className="hover:bg-transparent">
              <TableHead scope="col">Item</TableHead>
              <TableHead scope="col" className="max-sm:hidden">
                Status
              </TableHead>
              <TableHead scope="col">Basis</TableHead>
              <TableHead scope="col" className="text-right">
                Cases it holds
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {kinds.map((kind) => (
              <Fragment key={kind}>
                <TableRow className="bg-muted/30 hover:bg-muted/30">
                  <TableHead scope="colgroup" colSpan={4} className="h-8 text-xs font-medium text-muted-foreground">
                    {KINDS[kind]}
                  </TableHead>
                </TableRow>
                {payload.knowledge.map((entry, at) =>
                  entry.kind !== kind ? null : (
                    <TableRow key={entry.item.id} className="align-top">
                      <TableCell className="whitespace-nowrap max-sm:align-top">
                        <Item path={`knowledge.${at}.item`} item={entry.item} />
                        {/* A phone has no room for the status column, so the status sits under the item. */}
                        <div className="mt-1.5 sm:hidden">
                          <Standing payload={payload} entry={entry} />
                        </div>
                      </TableCell>
                      <TableCell className="whitespace-nowrap max-sm:hidden">
                        <Standing payload={payload} entry={entry} />
                      </TableCell>
                      <TableCell className="min-w-52 text-[0.8125rem] whitespace-normal sm:min-w-72">
                        <Fact path={`knowledge.${at}.note`} value={entry.note} />
                        {entry.proposes !== undefined && (
                          <p className="mt-1">
                            <span className="text-muted-foreground">Would decide: </span>
                            <Fact path={`knowledge.${at}.proposes`} value={entry.proposes} />
                          </p>
                        )}
                        <Cites path={`knowledge.${at}`} entry={entry} label={entry.status === 'proposed' ? 'Precedent' : 'Source'} />
                      </TableCell>
                      <TableCell className={cn('text-right tabular-nums', entry.holds === 0 && 'text-muted-foreground')}>
                        <Fact path={`knowledge.${at}.holds`} value={String(entry.holds)} />
                      </TableCell>
                    </TableRow>
                  ),
                )}
              </Fragment>
            ))}
          </TableBody>
        </Table>
      </div>
    </Panel>
  );
}

/** The records the server ran with, as it dated them, and the cases they moved. */
function Approved({ payload, heading }: { payload: OpsPayload; heading: Ref<HTMLHeadingElement> }) {
  return (
    <Panel id="approved" title="Approvals" heading={heading}>
      <ul className="mt-4 grid gap-3">
        {payload.approvals.map((approval, at) => (
          <li key={approval.item.id} className="grid gap-2.5 rounded-lg border bg-background/60 p-4">
            <span>
              <Item path={`approvals.${at}.item`} item={approval.item} /> approved by <Fact path={`approvals.${at}.role`} value={approval.role} /> on{' '}
              <When path={`approvals.${at}.date`} value={approval.date} />: <Fact path={`approvals.${at}.basis`} value={approval.basis} />
            </span>
            <p className="flex w-fit items-start gap-1.5 rounded-md border border-dashed bg-background px-2 py-1 text-xs text-muted-foreground">
              <FlaskConical aria-hidden className="mt-px size-3.5 shrink-0" />
              Simulated approval. Kept on this page only: a reload clears it. No rule or product file changes.
            </p>
          </li>
        ))}
      </ul>
      <div className={FRAME}>
        <Table className={cn('caption-top', HEADS)}>
          <TableCaption className="m-0 border-b px-3 py-2.5 text-left font-semibold text-foreground">Cases the approval changed</TableCaption>
          <TableHeader>
            <TableRow className="hover:bg-transparent">
              <TableHead scope="col">Case</TableHead>
              <TableHead scope="col">Clinic</TableHead>
              <TableHead scope="col">Before</TableHead>
              <TableHead scope="col" className="whitespace-normal">
                After the simulated approval
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {payload.changes.cases.map((change, at) => (
              <TableRow key={change.case}>
                <TableCell>
                  <a className="font-mono text-primary underline-offset-4 hover:underline" href={`?case=${change.case}`}>
                    <Fact path={`changes.cases.${at}.case`} value={change.case} />
                  </a>
                </TableCell>
                <TableCell className="font-mono text-[0.8125rem] text-muted-foreground">
                  <Fact path={`changes.cases.${at}.clinic`} value={change.clinic} />
                </TableCell>
                <TableCell>
                  <StatusBadge path={`changes.cases.${at}.before`} status={change.before} />
                </TableCell>
                <TableCell>
                  <StatusBadge path={`changes.cases.${at}.after`} status={change.after} />
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
      <p className={cn(NOTE, 'mt-4')}>
        <Fact path="changes.count" value={String(payload.changes.count)} /> cases changed.
      </p>
    </Panel>
  );
}

function Problems({ payload }: { payload: OpsPayload }) {
  return (
    <Panel id="problems" title="Record problems">
      <p className={cn(NOTE, 'mt-1')}>A case can have several; not all hold a case.</p>
      <ul className="mt-4 divide-y">
        {payload.recordProblems.map((problem, at) => (
          <li key={problem.field} className="py-2.5 text-sm">
            <Cases path={`recordProblems.${at}`} list={problem}>
              <span className="flex-1">{PROBLEMS[problem.field]}</span>
            </Cases>
          </li>
        ))}
      </ul>
    </Panel>
  );
}

function Time({ payload }: { payload: OpsPayload }) {
  const { assumptions, total } = payload.time;
  return (
    <Panel id="time" title="Estimated nurse time">
      <div className="mt-4 grid items-center gap-4 lg:grid-cols-2 lg:gap-8">
        <ul className="divide-y">
          {assumptions.map((assumption, at) => (
            <li key={assumption.status} className="flex flex-wrap items-center gap-2 py-2.5 text-sm">
              <StatusBadge path={`time.assumptions.${at}.status`} status={assumption.status} />
              <span className="flex-1 whitespace-nowrap">
                <Fact path={`time.assumptions.${at}.minutes`} value={String(assumption.minutes)} /> minutes a case
              </span>
              <Badge variant="outline" className={TAG}>
                Assumption, illustrative
              </Badge>
            </li>
          ))}
        </ul>
        <p className="rounded-lg border bg-muted/40 p-4 tabular-nums">
          {total.terms.map((term, at) => (
            <span key={term.status}>
              {at > 0 && ' + '}
              <Fact path={`time.total.terms.${at}.count`} value={String(term.count)} /> ×{' '}
              <Fact path={`time.total.terms.${at}.minutes`} value={String(term.minutes)} />
            </span>
          ))}{' '}
          ={' '}
          <strong className="font-semibold">
            <Fact path="time.total.minutes" value={String(total.minutes)} /> minutes, about <Fact path="time.total.hours" value={String(total.hours)} /> hours
          </strong>{' '}
          <span className="mt-1 block text-xs text-muted-foreground">Illustrative: built from the assumptions above</span>
        </p>
      </div>
    </Panel>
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
      <main className="mx-auto grid max-w-6xl gap-5 px-4 pb-16 lg:gap-6 lg:px-6">
        <p className="flex items-start gap-3 rounded-xl border bg-card p-4 text-[0.9375rem] leading-relaxed shadow-card">
          <span
            aria-hidden
            className="grid size-7 shrink-0 place-items-center rounded-md bg-needs-review-tint text-needs-review ring-1 ring-needs-review/25 ring-inset"
          >
            <Inbox className="size-4" />
          </span>
          <span className="min-w-0 pt-0.5">
            <strong className="font-semibold">
              <Fact path="waiting" value={String(payload.waiting)} /> cases wait for a person
            </strong>
            : needs review <Fact path="totals.needs_review.count" value={String(payload.totals.needs_review.count)} />, escalated{' '}
            <Fact path="totals.escalated.count" value={String(payload.totals.escalated.count)} />.
            <Advice payload={payload} />
          </span>
        </p>
        <Summary payload={payload} />
        <ByClinic payload={payload} />
        <div className="grid items-start gap-6 lg:grid-cols-2">
          <div className="grid gap-6">
            <Held payload={payload} />
            <Problems payload={payload} />
          </div>
          <Waiting payload={payload} pending={pending} onApprove={(approval) => void approve(approval)}>
            {/* Always in the page, so the result is announced when it arrives. */}
            <div role="status">
              {announced !== '' && (
                <Alert role="none" className="mt-4 border-counts/20 bg-counts-tint text-counts">
                  <CircleCheck />
                  <AlertDescription className="text-counts">{announced}</AlertDescription>
                </Alert>
              )}
            </div>
            {problem !== '' && (
              <Alert className="mt-4 border-needs-review/25 bg-needs-review-tint text-needs-review">
                <CircleAlert />
                <AlertDescription className="text-needs-review">{problem}</AlertDescription>
              </Alert>
            )}
          </Waiting>
        </div>
        {payload.approvals[0] !== undefined && <Approved payload={payload} heading={approvalsHeading} />}
        <Time payload={payload} />
        <Knowledge payload={payload} />
      </main>
    </>
  );
}
