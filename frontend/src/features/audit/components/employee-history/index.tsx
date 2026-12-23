import { History } from 'lucide-react';
import { TablePagination, usePageState } from '@/components/common/pagination';
import { Spinner } from '@/components/feedback/Spinner';
import { errorMessage } from '@/utils/errors';
import { useChangesPage } from '../../hooks/useAudit';
import { ChangeItem, useChangeNames } from '../change-item';

const RECENT = { page: 1, pageSize: 5 };

export function EmployeeHistory({ employeeId, recent = false }: { employeeId: string; recent?: boolean }) {
  const pg = usePageState(`employee-history-${recent ? 'recent' : 'all'}`, employeeId);
  const changes = useChangesPage({ entity: 'Employee', entityId: employeeId }, recent ? RECENT : pg.query);
  const names = useChangeNames();
  const rows = changes.data?.items ?? [];
  if (changes.isLoading) return <Spinner />;
  if (changes.isError) return <p className="py-6 text-center text-sm text-destructive">{errorMessage(changes.error)}</p>;
  return (
    <div data-testid={recent ? 'employee-recent-changes' : 'employee-history'}>
      {rows.length === 0
        ? <div className="flex flex-col items-center gap-2 py-8 text-sm text-muted-foreground"><History className="size-8" />Chưa có thay đổi nào.</div>
        : rows.map((c) => <ChangeItem key={c.id} c={c} names={names} />)}
      {!recent && <TablePagination state={pg} total={changes.data?.total} unit="thay đổi" className="mt-1 px-0 pb-0" />}
    </div>
  );
}
