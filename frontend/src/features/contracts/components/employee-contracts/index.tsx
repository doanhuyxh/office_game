import { FileSignature } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/common/card';
import { Spinner } from '@/components/feedback/Spinner';
import { errorMessage } from '@/utils/errors';
import { useEmployeeContracts } from '../../hooks/useContracts';
import type { IContract } from '../../types/contract.types';
import { EXPIRING_DAYS } from '../../utils/labels';
import { ContractDetails } from '../contract-details';

export const isContractExpiring = (c: IContract) => c.status === 'Active' && c.daysLeft != null && c.daysLeft <= EXPIRING_DAYS;

export function EmployeeContracts({ employeeId, canEdit }: { employeeId: string; canEdit: boolean }) {
  const { data, isLoading, isError, error } = useEmployeeContracts(employeeId);
  if (isLoading) return <Spinner />;
  if (isError) return <p className="py-6 text-center text-sm text-destructive">{errorMessage(error)}</p>;
  if (!data?.length) {
    return (
      <div className="flex flex-col items-center gap-2 py-10 text-sm text-muted-foreground" data-testid="employee-contracts-empty">
        <FileSignature className="size-8" />Chưa có hợp đồng nào. Tạo hợp đồng ở menu Hợp đồng.
      </div>
    );
  }
  return (
    <div className="grid gap-4" data-testid="employee-contracts">
      {data.map((c) => (
        <Card key={c.id}>
          <CardHeader><CardTitle className="text-base">Hợp đồng {c.number}</CardTitle></CardHeader>
          <CardContent><ContractDetails contract={c} canEdit={canEdit} masked /></CardContent>
        </Card>
      ))}
    </div>
  );
}
