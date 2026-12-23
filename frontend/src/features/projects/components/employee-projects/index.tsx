import { Link } from '@tanstack/react-router';
import { FolderKanban } from 'lucide-react';
import { StatusBadge } from '@/components/common/StatusBadge';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/common/table';
import { Spinner } from '@/components/feedback/Spinner';
import { errorMessage } from '@/utils/errors';
import { useEmployeeProjects } from '../../hooks/useProjects';
import { PROJECT_STATUS } from '../../utils/labels';

export function EmployeeProjects({ employeeId }: { employeeId: string }) {
  const { data, isLoading, isError, error } = useEmployeeProjects(employeeId);
  if (isLoading) return <Spinner />;
  if (isError) return <p className="py-6 text-center text-sm text-destructive">{errorMessage(error)}</p>;
  const rows = data ?? [];
  if (!rows.length) {
    return (
      <div className="flex flex-col items-center gap-2 py-10 text-sm text-muted-foreground" data-testid="projects-empty">
        <FolderKanban className="size-8" />Chưa tham gia dự án nào.
      </div>
    );
  }
  return (
    <div className="overflow-x-auto" data-testid="employee-projects">
      <Table>
        <TableHeader>
          <TableRow><TableHead>Dự án</TableHead><TableHead>Trạng thái</TableHead><TableHead>Vai trò</TableHead>
            <TableHead className="text-right">Việc chưa xong được giao</TableHead></TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((p) => (
            <TableRow key={p.id} data-testid="employee-project-row">
              <TableCell>
                <span className="font-mono text-xs text-muted-foreground">{p.code}</span>{' '}
                {p.canOpen
                  ? <Link to="/projects/$projectId" params={{ projectId: p.id }} className="font-medium hover:underline">{p.name}</Link>
                  : <span className="font-medium">{p.name}</span>}
              </TableCell>
              <TableCell><StatusBadge tone={PROJECT_STATUS[p.status].tone}>{PROJECT_STATUS[p.status].label}</StatusBadge></TableCell>
              <TableCell>{p.role === 'Manager' ? 'Quản lý dự án' : 'Thành viên'}</TableCell>
              <TableCell className="text-right tabular-nums">{p.openTasks}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}
