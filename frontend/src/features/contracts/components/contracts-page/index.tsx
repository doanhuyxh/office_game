import { confirmDialog } from '@/components/common/confirm-dialog';
import { useState } from 'react';
import { AlertTriangle, MoreHorizontal, Plus, Search } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/common/button';
import { Card, CardDescription, CardHeader, CardTitle } from '@/components/common/card';
import { Dialog, DialogBody, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/common/dialog';
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger,
} from '@/components/common/dropdown-menu';
import { FormField } from '@/components/common/FormField';
import { Input } from '@/components/common/input';
import { Label } from '@/components/common/label';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/common/table';
import { TablePagination, usePageState } from '@/components/common/pagination';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/common/tabs';
import { Textarea } from '@/components/common/textarea';
import { PageHeader } from '@/components/layout/PageHeader';
import { hasRole, useMe } from '@/features/auth';
import { useDebounce } from '@/hooks/useDebounce';
import { formatDate } from '@/utils/date';
import { cn } from '@/utils/cn';
import { errorMessage, fieldErrors } from '@/utils/errors';
import { useContractsPage, useContractSummary, useCreateSignRequest, useDeleteContract, useMyContracts, useTerminateContract } from '../../hooks/useContracts';
import type { ContractFilter, IContract, IContractSummary } from '../../types/contract.types';
import { CONTRACT_TYPE, EXPIRING_DAYS, formatMoney } from '../../utils/labels';
import { ContractDetails, ContractStatusBadge } from '../contract-details';
import { ContractFormDialog } from '../contract-form-dialog';
import { PendingSignBanner, SignRequestList } from '../sign-panel';
import { GenerateFromTemplateDialog, TemplatesPanel } from '../templates-panel';
import { ColumnsMenu, useColumns, type ColumnDef } from '@/components/common/columns';
import { useTabParam } from '@/hooks/useTabParam';

const CONTRACT_COLUMNS: ColumnDef[] = [
  { id: 'employee', label: 'Nhân viên', required: true }, { id: 'number', label: 'Số HĐ' }, { id: 'type', label: 'Loại' },
  { id: 'term', label: 'Thời hạn' }, { id: 'salary', label: 'Lương hiện tại' }, { id: 'status', label: 'Trạng thái' },
];
/** Lọc + đếm do BE làm (`?filter=`, `/summary`). */
const FILTERS: { value: ContractFilter; label: string; count: (s: IContractSummary) => number }[] = [
  { value: 'all', label: 'Tất cả', count: (s) => s.all },
  { value: 'active', label: 'Đang hiệu lực', count: (s) => s.active },
  { value: 'expiring', label: `Sắp hết hạn (≤ ${EXPIRING_DAYS} ngày)`, count: (s) => s.expiring },
  { value: 'ended', label: 'Hết hạn / chấm dứt', count: (s) => s.ended },
];

function TerminateDialog({ contract, onClose }: { contract: IContract | null; onClose: () => void }) {
  const terminate = useTerminateContract();
  const [date, setDate] = useState('');
  const [reason, setReason] = useState('');
  const errors = fieldErrors(terminate.error);
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!contract) return;
    terminate.mutate({ id: contract.id, terminatedOn: date, reason }, {
      onSuccess: () => { toast.success('Đã ghi nhận chấm dứt hợp đồng'); setDate(''); setReason(''); onClose(); },
      onError: (err) => !Object.keys(fieldErrors(err)).length && toast.error(errorMessage(err)),
    });
  };
  return (
    <Dialog open={!!contract} onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Chấm dứt hợp đồng {contract?.number}</DialogTitle>
          <DialogDescription>{contract?.employee.fullName}. Hợp đồng hết hạn tự nhiên thì không cần thao tác này.</DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="contents">
          <DialogBody className="grid gap-4">
            <FormField id="t-date" label="Ngày làm việc cuối *" type="date" required value={date} onChange={(e) => setDate(e.target.value)} error={errors.terminatedOn} />
            <div className="grid gap-2">
              <Label htmlFor="t-reason">Lý do *</Label>
              <Textarea id="t-reason" rows={2} maxLength={500} required value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Vd: Nghỉ việc theo nguyện vọng" />
              {errors.reason && <p className="text-xs text-destructive">{errors.reason}</p>}
            </div>
          </DialogBody>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>Huỷ</Button>
            <Button type="submit" variant="destructive" loading={terminate.isPending}>Chấm dứt</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** HR: mọi hợp đồng, lọc theo trạng thái, tìm theo nhân viên; cảnh báo nhân viên chưa có hợp đồng hiệu lực. */
function AllContracts() {
  const [filter, setFilter] = useState<ContractFilter>('all');
  const [search, setSearch] = useState('');
  const q = useDebounce(search.trim(), 300);
  const pg = usePageState('contracts', `${filter}|${q}`);
  const { data, isLoading } = useContractsPage(filter, q, pg.query);
  const rows = data?.items ?? [];
  const { data: summary } = useContractSummary();
  const withoutContract = summary?.withoutContract ?? [];
  const remove = useDeleteContract();
  const sendSign = useCreateSignRequest();
  const cols = useColumns('contracts', CONTRACT_COLUMNS);
  const v = cols.show;
  const [viewing, setViewing] = useState<string | null>(null);
  const [editing, setEditing] = useState<IContract | null | undefined>(undefined); // undefined = đóng, null = thêm mới
  const [terminating, setTerminating] = useState<IContract | null>(null);
  const [generating, setGenerating] = useState<IContract | null>(null);
  const current = rows.find((c) => c.id === viewing) ?? null;

  return (
    <div className="space-y-4">
      {withoutContract.length > 0 && (
        <div className="flex gap-2 rounded-lg border border-warning/40 bg-warning/10 p-3 text-sm" data-testid="no-contract-alert">
          <AlertTriangle className="mt-0.5 size-4 shrink-0 text-warning" />
          <span>
            <b>{withoutContract.length} nhân viên đang làm chưa có hợp đồng hiệu lực:</b>{' '}
            {withoutContract.map((e) => `${e.code} ${e.fullName}`).join(', ')}
          </span>
        </div>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-56 flex-1">
          <Search className="absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input className="pl-8" placeholder="Tìm theo tên, mã nhân viên, số hợp đồng…" value={search} onChange={(e) => setSearch(e.target.value)} />
        </div>
        <div className="flex flex-wrap gap-1">
          {FILTERS.map((f) => (
            <Button key={f.value} size="sm" variant={filter === f.value ? 'default' : 'outline'} onClick={() => setFilter(f.value)}>
              {f.label} <span className="opacity-70">{summary ? f.count(summary) : ''}</span>
            </Button>
          ))}
        </div>
        <div className="ms-auto flex items-center gap-2">
          <ColumnsMenu state={cols} />
          <Button onClick={() => setEditing(null)} data-testid="contract-new"><Plus /> Thêm hợp đồng</Button>
        </div>
      </div>
      <div className="rounded-xl border bg-card">
        <Table>
          <TableHeader>
            <TableRow><TableHead>Nhân viên</TableHead>{v('number') && <TableHead>Số HĐ</TableHead>}{v('type') && <TableHead>Loại</TableHead>}{v('term') && <TableHead>Thời hạn</TableHead>}
              {v('salary') && <TableHead className="text-right">Lương hiện tại</TableHead>}{v('status') && <TableHead>Trạng thái</TableHead>}<TableHead className="w-12" /></TableRow>
          </TableHeader>
          <TableBody>
            {isLoading && <TableRow><TableCell colSpan={cols.span(1)} className="text-center text-muted-foreground">Đang tải…</TableCell></TableRow>}
            {!isLoading && rows.length === 0 && <TableRow><TableCell colSpan={cols.span(1)} className="py-8 text-center text-muted-foreground">Không có hợp đồng nào</TableCell></TableRow>}
            {rows.map((c) => (
              <TableRow key={c.id} className="cursor-pointer" onClick={() => setViewing(c.id)}>
                <TableCell>
                  <span className="font-mono text-xs text-muted-foreground">{c.employee.code}</span> {c.employee.fullName}
                  {c.employee.departmentName && <div className="text-xs text-muted-foreground">{c.employee.departmentName}</div>}
                </TableCell>
                {v('number') && <TableCell className="font-mono text-xs">{c.number}{c.amendments.length > 0 && <span className="ml-1 text-muted-foreground">+{c.amendments.length} PL</span>}</TableCell>}
                {v('type') && <TableCell className="text-sm">{CONTRACT_TYPE[c.type]}</TableCell>}
                {v('term') && <TableCell className="text-sm tabular-nums">{formatDate(c.startDate)} → {c.endDate ? formatDate(c.endDate) : '∞'}</TableCell>}
                {v('salary') && <TableCell className="text-right tabular-nums">{formatMoney(c.currentSalary)}</TableCell>}
                {v('status') && <TableCell><ContractStatusBadge c={c} /></TableCell>}
                <TableCell onClick={(e) => e.stopPropagation()}>
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild><Button size="icon" variant="ghost" className="size-8" aria-label="Thao tác"><MoreHorizontal /></Button></DropdownMenuTrigger>
                    <DropdownMenuContent align="end">
                      <DropdownMenuItem onSelect={() => setViewing(c.id)}>Xem chi tiết</DropdownMenuItem>
                      <DropdownMenuItem onSelect={() => setEditing(c)}>Sửa</DropdownMenuItem>
                      <DropdownMenuItem onSelect={() => setGenerating(c)}>Xuất từ mẫu…</DropdownMenuItem>
                      <DropdownMenuItem disabled={!c.file?.name.toLowerCase().endsWith('.pdf')} onSelect={async () => await confirmDialog({ title: `Gửi ${c.employee.fullName} ký điện tử hợp đồng ${c.number}?`, description: 'Nhân viên nhận thông báo, xác thực bằng OTP email.', confirmText: 'Gửi ký', onConfirm: () => sendSign.mutateAsync(c.id) }) &&
                        toast.success('Đã gửi yêu cầu ký')}>
                        Gửi ký điện tử{!c.file?.name.toLowerCase().endsWith('.pdf') && ' (cần file PDF)'}</DropdownMenuItem>
                      {!c.terminatedOn && c.status !== 'Expired' && <DropdownMenuItem onSelect={() => setTerminating(c)}>Chấm dứt…</DropdownMenuItem>}
                      <DropdownMenuSeparator />
                      <DropdownMenuItem variant="destructive" onSelect={async () => await confirmDialog({ title: `Xoá hợp đồng ${c.number}?`, description: 'Chỉ dùng khi nhập nhầm.', confirmText: 'Xoá', destructive: true, onConfirm: () => remove.mutateAsync(c.id) }) &&
                        toast.success('Đã xoá')}>Xoá (nhập nhầm)</DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
        <TablePagination state={pg} total={data?.total} unit="hợp đồng" />
      </div>
      <Dialog open={!!current} onOpenChange={(o) => !o && setViewing(null)}>
        <DialogContent className="sm:max-w-2xl">
          <DialogHeader><DialogTitle>Hợp đồng {current?.number}</DialogTitle></DialogHeader>
          <DialogBody className="grid gap-4">
            {current && <ContractDetails contract={current} canEdit />}
            {current && <SignRequestList contractId={current.id} isHr />}
          </DialogBody>
          <DialogFooter>
            {current && <Button variant="outline" onClick={() => { setEditing(current); setViewing(null); }}>Sửa hợp đồng</Button>}
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <ContractFormDialog open={editing !== undefined} contract={editing} onClose={() => setEditing(undefined)} />
      <TerminateDialog contract={terminating} onClose={() => setTerminating(null)} />
      <GenerateFromTemplateDialog contract={generating} onClose={() => setGenerating(null)} />
    </div>
  );
}

/** Hợp đồng của chính mình (chỉ xem, tải file). */
function MyContracts() {
  const { data: rows = [], isLoading, noProfile } = useMyContracts();
  if (noProfile)
    return <Card><CardHeader><CardTitle className="text-base">Tài khoản chưa gắn hồ sơ nhân viên</CardTitle><CardDescription>Tài khoản quản trị hệ thống không có hợp đồng.</CardDescription></CardHeader></Card>;
  if (isLoading) return <p className="text-sm text-muted-foreground">Đang tải…</p>;
  if (rows.length === 0) return <p className="text-sm text-muted-foreground">Chưa có hợp đồng nào. Liên hệ HR nếu bạn nghĩ đây là sai sót.</p>;
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      {rows.map((c) => (
        <Card key={c.id} className={cn('px-6', c.status === 'Active' && 'border-success/40')}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <CardTitle>{c.number}</CardTitle>
            <ContractStatusBadge c={c} />
          </div>
          <ContractDetails contract={c} canEdit={false} />
          <SignRequestList contractId={c.id} isHr={false} />
        </Card>
      ))}
    </div>
  );
}

export function ContractsPage() {
  const { data: me } = useMe();
  const isHr = hasRole(me, 'admin', 'hr');
  const [tab, setTab] = useTabParam('all', ['all', 'templates', 'my']);
  return (
    <div className="space-y-6">
      <PageHeader title="Hợp đồng lao động" />
      <PendingSignBanner />
      {isHr ? (
        <Tabs value={tab} onValueChange={setTab}>
          <TabsList><TabsTrigger value="all">Tất cả hợp đồng</TabsTrigger><TabsTrigger value="templates">Mẫu hợp đồng</TabsTrigger><TabsTrigger value="my">Của tôi</TabsTrigger></TabsList>
          <TabsContent value="all" className="mt-4"><AllContracts /></TabsContent>
          <TabsContent value="templates" className="mt-4"><TemplatesPanel /></TabsContent>
          <TabsContent value="my" className="mt-4"><MyContracts /></TabsContent>
        </Tabs>
      ) : <MyContracts />}
    </div>
  );
}
