import { Spinner } from '@/components/feedback/Spinner';
import { errorMessage } from '@/utils/errors';
import { useEmployeeBalance } from '../../hooks/useLeave';
import { BalanceCard } from '../balance-cards';

export function EmployeeLeaveBalance({ employeeId }: { employeeId: string }) {
  const { data, isLoading, isError, error } = useEmployeeBalance(employeeId);
  if (isLoading) return <Spinner />;
  if (isError) return <p className="py-6 text-center text-sm text-destructive">{errorMessage(error)}</p>;
  if (!data) return null;
  return <BalanceCard b={data} />;
}
