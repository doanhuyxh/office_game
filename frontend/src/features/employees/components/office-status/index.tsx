import { cn } from '@/utils/cn';
import type { IOfficeStatus } from '../../types/employee.types';
import { OFFICE_STATUS } from '../../utils/labels';

const DOT_CLASS = {
  danger: 'bg-destructive text-destructive-foreground',
  ok: 'bg-success',
  idle: 'bg-warning',
} as const;

const describe = (s: IOfficeStatus) => [OFFICE_STATUS[s.status].label, s.detail].filter(Boolean).join(': ');

export function OfficeDot({ status }: { status: IOfficeStatus }) {
  const { tone } = OFFICE_STATUS[status.status];
  return (
    <span role="img" aria-label={describe(status)} title={describe(status)} data-testid="office-dot" data-status={status.status}
      className={cn('absolute -right-0.5 -bottom-0.5 flex size-3 items-center justify-center rounded-full text-[9px] leading-none font-bold ring-2 ring-card', DOT_CLASS[tone])}>
      {tone === 'danger' ? '!' : null}
    </span>
  );
}

export function OfficeCell({ status, unknown }: { status?: IOfficeStatus; unknown: boolean }) {
  if (unknown) return <span className="text-muted-foreground">Không rõ</span>;
  if (!status) return <span className="text-muted-foreground">—</span>;
  return (
    <div className="max-w-56" title={describe(status)} data-testid="office-cell">
      <div className={cn('truncate', OFFICE_STATUS[status.status].tone === 'danger' && 'font-medium text-destructive')}>{OFFICE_STATUS[status.status].label}</div>
      {status.detail && <div className="truncate text-xs text-muted-foreground">{status.detail}</div>}
    </div>
  );
}
