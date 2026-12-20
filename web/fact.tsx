import { ArrowRight, Ban, CircleArrowUp, CircleCheck, CircleDashed, CircleHelp, CirclePlus, SquareDashed, type LucideIcon } from 'lucide-react';
import { Badge } from './components/ui/badge.tsx';
import { cn } from './lib/utils.ts';
import { LABELS, shown, type Status } from './format.ts';

// Every sourced value is rendered with the payload path it came from (invariant 2), so a test can trace each one back.
export const Fact = ({ path, value }: { path: string; value: string }) => <span data-path={path}>{shown(value)}</span>;
export const When = ({ path, value }: { path: string; value: string }) => (
  <time dateTime={value} data-path={path}>
    {shown(value)}
  </time>
);

/** DESIGN.md: each status draws its own icon, so two statuses never differ by colour alone. */
const ICONS: Record<Status, LucideIcon> = {
  counts: CircleCheck,
  complete: CircleCheck,
  settled: CircleCheck,
  does_not_count: Ban,
  needs_review: CircleHelp,
  unsupported: SquareDashed,
  extraneous: CirclePlus,
  due: ArrowRight,
  undecided: CircleDashed,
  escalated: CircleArrowUp,
};

const TEXT: Record<Status, string> = {
  counts: 'text-counts',
  complete: 'text-counts',
  settled: 'text-counts',
  does_not_count: 'text-does-not-count',
  needs_review: 'text-needs-review',
  unsupported: 'text-unsupported',
  extraneous: 'text-extraneous',
  due: 'text-due',
  undecided: 'text-undecided',
  escalated: 'text-escalated',
};

/**
 * A status as its drawn icon and word. The label's text glyph stays for screen readers and the page's text, so the
 * words a reader hears and a test reads are DESIGN.md's label; the eye gets the drawn icon in its place.
 */
const Label = ({ status }: { status: Status }) => {
  const Icon = ICONS[status];
  return (
    <>
      <Icon aria-hidden className="size-3.5 shrink-0" strokeWidth={2.25} />
      <span className="sr-only">{LABELS[status].icon} </span>
      {LABELS[status].word}
    </>
  );
};

// Below 64rem a label may wrap, so the operations view's clinic table keeps to a 390 px screen.
export const StatusLabel = ({ path, status, className }: { path: string; status: Status; className?: string }) => (
  <Badge variant={status} data-path={path} className={cn('max-lg:whitespace-normal', className)}>
    <Label status={status} />
  </Badge>
);

/** A status as a plain icon and word, without the chip: for a column head or a stat card that already frames it. */
export const StatusWord = ({ path, status, className }: { path: string; status: Status; className?: string }) => (
  <span data-path={path} className={cn('inline-flex items-center gap-1.5 font-medium', TEXT[status], className)}>
    <Label status={status} />
  </span>
);
