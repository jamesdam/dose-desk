import { Badge } from './components/ui/badge.tsx';
import { shown, type Status } from './format.ts';

// Every sourced value is rendered with the payload path it came from (invariant 2), so a test can trace each one back.
export const Fact = ({ path, value }: { path: string; value: string }) => <span data-path={path}>{shown(value)}</span>;
export const When = ({ path, value }: { path: string; value: string }) => (
  <time dateTime={value} data-path={path}>
    {shown(value)}
  </time>
);
// Below 64rem a label may wrap, so the operations view's clinic table keeps to a 390 px screen.
export const StatusLabel = ({ path, status }: { path: string; status: Status }) => (
  <Badge variant={status} data-path={path} className="rounded-md text-[0.8125rem] max-lg:whitespace-normal">
    {shown(status)}
  </Badge>
);
