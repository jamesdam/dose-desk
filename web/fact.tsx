import { shown, type Status } from './format.ts';

// Every sourced value is rendered with the payload path it came from (invariant 2), so a test can trace each one back.
export const Fact = ({ path, value }: { path: string; value: string }) => <span data-path={path}>{shown(value)}</span>;
export const When = ({ path, value }: { path: string; value: string }) => (
  <time dateTime={value} data-path={path}>
    {shown(value)}
  </time>
);
export const StatusLabel = ({ path, status }: { path: string; status: Status }) => (
  <span className={`status ${status}`} data-path={path}>
    {shown(status)}
  </span>
);
