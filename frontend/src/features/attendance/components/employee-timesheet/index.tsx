import { useState } from 'react';
import { Spinner } from '@/components/feedback/Spinner';
import { errorMessage } from '@/utils/errors';
import { useEmployeeMonth } from '../../hooks/useAttendance';
import { currentMonth } from '../../utils/labels';
import { MonthPicker } from '../month-picker';
import { MonthTimesheet } from '../month-timesheet';

export function EmployeeTimesheet({ employeeId }: { employeeId: string }) {
  const [month, setMonth] = useState(currentMonth());
  const { data, isLoading, isError, error } = useEmployeeMonth(employeeId, month);
  return (
    <div className="space-y-3" data-testid="employee-timesheet">
      <div className="flex items-center justify-between gap-2">
        <h3 className="font-semibold">Bảng công tháng</h3>
        <MonthPicker value={month} onChange={setMonth} />
      </div>
      {isLoading ? <Spinner /> : isError ? <p className="py-6 text-center text-sm text-destructive">{errorMessage(error)}</p>
        : data ? <MonthTimesheet data={data} /> : null}
    </div>
  );
}
