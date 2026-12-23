import { useState, type ReactNode } from 'react';
import { Eye, EyeOff, Wallet } from 'lucide-react';
import { Button } from '@/components/common/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/common/card';
import { Dialog, DialogBody, DialogContent, DialogHeader, DialogTitle } from '@/components/common/dialog';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/common/table';
import { Spinner } from '@/components/feedback/Spinner';
import { errorMessage } from '@/utils/errors';
import { formatMoney } from '@/utils/money';
import { useEmployeePayroll } from '../../hooks/usePayroll';
import type { IMyPayslip, IPayProfile } from '../../types/payroll.types';
import { PayslipView } from '../payslip-view';

const monthLabel = (m: string) => `${m.slice(5)}/${m.slice(0, 4)}`;
const HIDDEN = <span className="tracking-widest text-muted-foreground" data-testid="masked-value">••••••</span>;

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid grid-cols-[9rem_minmax(0,1fr)] gap-2 py-1.5 text-sm">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="min-w-0 break-words">{children || <span className="text-muted-foreground">—</span>}</dd>
    </div>
  );
}

function TaxProfile({ p }: { p: IPayProfile }) {
  return (
    <Card data-testid="employee-tax-profile">
      <CardHeader><CardTitle className="text-base">Hồ sơ thuế & bảo hiểm</CardTitle></CardHeader>
      <CardContent>
        <dl>
          <Field label="Người phụ thuộc">{`${p.dependents} người`}</Field>
          <Field label="Bảo hiểm">{p.insured === null ? 'Tự động theo hợp đồng' : p.insured ? 'Có đóng' : 'Không đóng'}</Field>
          <Field label="MST cá nhân">{p.taxCode && <span className="font-mono text-xs">{p.taxCode}</span>}</Field>
          <Field label="Ghi chú">{p.note}</Field>
        </dl>
      </CardContent>
    </Card>
  );
}

export function EmployeePayroll({ employeeId }: { employeeId: string }) {
  const { data, isLoading, isError, error } = useEmployeePayroll(employeeId);
  const [shown, setShown] = useState(false);
  const [open, setOpen] = useState<IMyPayslip | null>(null);
  if (isLoading) return <Spinner />;
  if (isError) return <p className="py-6 text-center text-sm text-destructive">{errorMessage(error)}</p>;
  if (!data) return null;
  const money = (n: number) => (shown ? formatMoney(n) : HIDDEN);
  return (
    <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-[minmax(0,1fr)_340px]" data-testid="employee-payroll">
      <Card>
        <CardHeader className="flex flex-row items-center justify-between gap-2">
          <CardTitle className="text-base">Phiếu lương đã chốt</CardTitle>
          {data.payslips.length > 0 && (
            <Button size="sm" variant="ghost" aria-pressed={shown} onClick={() => setShown(!shown)} data-testid="payroll-reveal">
              {shown ? <EyeOff /> : <Eye />}{shown ? 'Ẩn số' : 'Hiện số'}
            </Button>
          )}
        </CardHeader>
        <CardContent>
          {data.payslips.length === 0 ? (
            <div className="flex flex-col items-center gap-2 py-10 text-sm text-muted-foreground" data-testid="payroll-empty">
              <Wallet className="size-8" />Chưa có phiếu lương nào ở kỳ đã chốt.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow><TableHead>Tháng</TableHead><TableHead className="text-right">Tổng thu nhập</TableHead><TableHead className="text-right">Thuế TNCN</TableHead>
                    <TableHead className="text-right">Thực lĩnh</TableHead><TableHead className="w-20" /></TableRow>
                </TableHeader>
                <TableBody>
                  {data.payslips.map((p) => (
                    <TableRow key={p.periodId} data-testid="payslip-row">
                      <TableCell className="font-medium">{monthLabel(p.month)}</TableCell>
                      <TableCell className="text-right tabular-nums">{money(p.data.gross)}</TableCell>
                      <TableCell className="text-right tabular-nums">{money(p.data.tax)}</TableCell>
                      <TableCell className="text-right font-semibold tabular-nums">{money(p.data.net)}</TableCell>
                      <TableCell><Button size="sm" variant="ghost" onClick={() => setOpen(p)}>Xem</Button></TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>
      <TaxProfile p={data.profile} />
      <Dialog open={!!open} onOpenChange={(o) => !o && setOpen(null)}>
        <DialogContent className="sm:max-w-3xl">
          <DialogHeader><DialogTitle>Phiếu lương tháng {open && monthLabel(open.month)}</DialogTitle></DialogHeader>
          {open && <DialogBody><PayslipView d={open.data} /></DialogBody>}
        </DialogContent>
      </Dialog>
    </div>
  );
}
