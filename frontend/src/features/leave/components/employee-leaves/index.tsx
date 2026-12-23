import { useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/common/card';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/common/select';
import { StatusBadge } from '@/components/common/StatusBadge';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/common/table';
import { TablePagination, usePageState } from '@/components/common/pagination';
import { formatDate, todayVn } from '@/utils/date';
import { errorMessage } from '@/utils/errors';
import { useEmployeeLeavesPage } from '../../hooks/useLeave';
import type { ILeaveRequest } from '../../types/leave.types';
import { fmtDays, LEAVE_STATUS, PERIOD_LABEL } from '../../utils/labels';

const range = (r: ILeaveRequest) =>
  r.startDate === r.endDate ? `${formatDate(r.startDate)}${r.period !== 'FullDay' ? ` · ${PERIOD_LABEL[r.period]}` : ''}` : `${formatDate(r.startDate)} → ${formatDate(r.endDate)}`;

export function EmployeeLeaves({ employeeId }: { employeeId: string }) {
  const thisYear = Number(todayVn().slice(0, 4));
  const [year, setYear] = useState(thisYear);
  const pg = usePageState('employee-leaves', `${employeeId}-${year}`);
  const { data, isLoading, isError, error } = useEmployeeLeavesPage(employeeId, year, pg.query);
  const rows = data?.items ?? [];
  return (
    <Card data-testid="employee-leaves">
      <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
        <CardTitle className="text-base">Đơn nghỉ đã duyệt / chờ duyệt</CardTitle>
        <Select value={String(year)} onValueChange={(v) => setYear(Number(v))}>
          <SelectTrigger className="w-32" aria-label="Năm"><SelectValue /></SelectTrigger>
          <SelectContent>
            {[0, 1, 2, 3, 4].map((i) => <SelectItem key={i} value={String(thisYear - i)}>Năm {thisYear - i}</SelectItem>)}
          </SelectContent>
        </Select>
      </CardHeader>
      <CardContent>
        <div className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow><TableHead>Loại</TableHead><TableHead>Thời gian</TableHead><TableHead className="text-right">Số ngày</TableHead><TableHead>Lý do</TableHead>
                <TableHead>Trạng thái</TableHead></TableRow>
            </TableHeader>
            <TableBody>
              {isLoading && <TableRow><TableCell colSpan={5} className="text-center text-muted-foreground">Đang tải…</TableCell></TableRow>}
              {isError && <TableRow><TableCell colSpan={5} className="py-6 text-center text-destructive">{errorMessage(error)}</TableCell></TableRow>}
              {!isLoading && !isError && rows.length === 0 && (
                <TableRow><TableCell colSpan={5} className="py-8 text-center text-muted-foreground" data-testid="leaves-empty">Không có đơn nghỉ nào trong năm {year}</TableCell></TableRow>
              )}
              {rows.map((r) => (
                <TableRow key={r.id} data-testid="employee-leave-row">
                  <TableCell>{r.leaveTypeName}</TableCell>
                  <TableCell className="text-sm">{range(r)}</TableCell>
                  <TableCell className="text-right font-mono">{fmtDays(r.days)}</TableCell>
                  <TableCell className="max-w-64 text-sm text-muted-foreground">{r.reason}</TableCell>
                  <TableCell><StatusBadge tone={LEAVE_STATUS[r.status].tone}>{LEAVE_STATUS[r.status].label}</StatusBadge></TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
        <TablePagination state={pg} total={data?.total} unit="đơn" />
      </CardContent>
    </Card>
  );
}
