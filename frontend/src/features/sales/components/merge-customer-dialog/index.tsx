import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/common/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/common/dialog';
import { FormField } from '@/components/common/FormField';
import { errorMessage, fieldErrors } from '@/utils/errors';
import { cn } from '@/utils/cn';
import { salesApi } from '../../api/sales.api';
import { useCustomers, useSalesMutation } from '../../hooks/useSales';
import type { ICustomer, IMergeRequest } from '../../types/sales.types';

/**
 * Gộp khách này vào khách khác (TEST-324): chuyển liên hệ, chăm sóc, lượt đến, cơ hội, báo giá, hợp đồng (kèm công nợ) sang khách giữ lại; khách này ngừng.
 * Không gộp ngược. Gợi ý tìm sẵn theo SĐT / email của khách.
 */
export function MergeCustomerDialog({ open, customer, onClose, onMerged }: { open: boolean; customer: ICustomer; onClose: () => void; onMerged: (targetId: string) => void }) {
  const [search, setSearch] = useState('');
  const [target, setTarget] = useState<ICustomer | null>(null);
  const [reason, setReason] = useState('');
  const found = useCustomers(search.trim(), false, { page: 1, pageSize: 8 }).data?.items.filter((x) => x.id !== customer.id) ?? [];
  const merge = useSalesMutation((b: IMergeRequest) => salesApi.mergeCustomer(customer.id, b));
  useEffect(() => {
    if (!open) return;
    merge.reset();
    setSearch(customer.phone ?? customer.email ?? '');
    setTarget(null);
    setReason('');
    /* eslint-disable-next-line react-hooks/exhaustive-deps */
  }, [open, customer.id]);
  const errors = fieldErrors(merge.error);
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Gộp {customer.code} vào khách khác</DialogTitle>
          <DialogDescription>
            Chuyển liên hệ, chăm sóc, lượt đến, cơ hội, báo giá, hợp đồng (kèm công nợ) sang khách giữ lại; {customer.code} ngừng và không gộp ngược được.
            Sổ thu chi giữ nguyên tên khách lúc thu.
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-3">
          <FormField id="merge-search" label="Tìm khách giữ lại" placeholder="Tên, mã, SĐT, email…" value={search} onChange={(e) => setSearch(e.target.value)} />
          <div className="grid max-h-64 gap-1 overflow-y-auto" role="listbox" aria-label="Khách giữ lại">
            {found.length === 0 && <p className="text-sm text-muted-foreground">Không có khách khớp</p>}
            {found.map((x) => (
              <button key={x.id} type="button" role="option" aria-selected={target?.id === x.id} onClick={() => setTarget(x)}
                className={cn('rounded-md border px-3 py-2 text-left text-sm hover:bg-muted', target?.id === x.id && 'border-primary bg-primary/5')}>
                <div className="font-medium">{x.code} · {x.name}</div>
                <div className="text-xs text-muted-foreground">{[x.phone, x.email, `Phụ trách: ${x.ownerName}`].filter(Boolean).join(' · ')}</div>
              </button>
            ))}
          </div>
          {errors.targetId && <p className="text-sm text-destructive">{errors.targetId}</p>}
          <FormField id="merge-reason" label="Lý do" maxLength={500} placeholder="Vd: cùng người, nhập 2 lần" value={reason} onChange={(e) => setReason(e.target.value)} error={errors.reason} />
        </div>
        <DialogFooter>
          <Button type="button" variant="outline" onClick={onClose}>Huỷ</Button>
          <Button type="button" variant="destructive" disabled={!target} loading={merge.isPending} loadingText="Đang gộp…"
            onClick={() => target && merge.mutate({ targetId: target.id, reason: reason || null }, {
              onSuccess: (r) => { toast.success(`Đã gộp vào ${r.targetCode}`); onMerged(r.targetId); },
              onError: (err) => !Object.keys(fieldErrors(err)).length && toast.error(errorMessage(err)),
            })}>
            Gộp vào {target?.code ?? '…'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
