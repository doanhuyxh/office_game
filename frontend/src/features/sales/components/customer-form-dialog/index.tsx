import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/common/button';
import { Checkbox } from '@/components/common/checkbox';
import { Dialog, DialogBody, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/common/dialog';
import { FormField } from '@/components/common/FormField';
import { PhoneField } from '@/components/common/phone-field';
import { SelectField } from '@/components/common/SelectField';
import { useEmployees } from '@/features/employees';
import { errorMessage, fieldErrors } from '@/utils/errors';
import { salesApi } from '../../api/sales.api';
import { useSalesMutation } from '../../hooks/useSales';
import type { CustomerKind, IAttributionInput, ICustomerDetail, ICustomerRequest } from '../../types/sales.types';
import { AttributionFields, attributionToInput, hasAttributionInput } from '../attribution-fields';
import { DuplicatePanel } from '../duplicate-panel';
import { CUSTOMER_KIND } from '../../utils/labels';
import { duplicateInfo, type IDuplicateInfo } from '../../utils/duplicate';

const empty: ICustomerRequest = { name: '', kind: 'Company', taxCode: '', address: '', phone: '', email: '', source: '', note: '', ownerEmployeeId: null, isActive: true };

/** Thêm / sửa khách hàng. Người phụ trách mặc định = tôi; giao cho người khác chỉ được nếu là cấp dưới (back-end kiểm tra). */
export function CustomerFormDialog({ open, detail, onClose, onCreated }: { open: boolean; detail?: ICustomerDetail | null; onClose: () => void; onCreated?: (id: string) => void }) {
  const [f, setF] = useState<ICustomerRequest>(empty);
  const [attr, setAttr] = useState<IAttributionInput>({});
  const employees = useEmployees().data ?? [];
  const save = useSalesMutation((b: ICustomerRequest) => salesApi.saveCustomer(detail?.customer.id, b));
  const touch = useSalesMutation((id: string) => salesApi.addTouch(id, { attribution: attr, note: 'Nhập trùng SĐT / email khi tạo khách mới' }));
  // Trùng SĐT / email khi tạo (409) — giữ lại khi đang nhập lý do "vẫn tạo khách mới" (lỗi lúc đó là lỗi khác).
  const [dup, setDup] = useState<IDuplicateInfo | null>(null);
  useEffect(() => {
    if (!open) return;
    save.reset();
    touch.reset();
    setDup(null);
    const c = detail?.customer;
    setF(c ? { name: c.name, kind: c.kind, taxCode: c.taxCode ?? '', address: detail?.address ?? '', phone: c.phone ?? '', email: c.email ?? '', source: c.source ?? '',
      note: detail?.note ?? '', ownerEmployeeId: c.ownerEmployeeId, isActive: c.isActive } : empty);
    setAttr(attributionToInput(c?.attribution));
    /* eslint-disable-next-line react-hooks/exhaustive-deps */
  }, [open, detail?.customer.id]);
  const errors = fieldErrors(save.error);
  const set = <K extends keyof ICustomerRequest>(k: K, v: ICustomerRequest[K]) => setF((x) => ({ ...x, [k]: v }));
  const submit = (force?: { reason: string }) => {
    // Khách mới luôn gửi nguồn (BE bắt buộc kênh); sửa khách: chưa nhập gì → không gửi, BE giữ nguyên.
    const attribution = !detail || hasAttributionInput(attr) ? attr : undefined;
    save.mutate({ ...f, ownerEmployeeId: f.ownerEmployeeId || null, attribution, ...(force ? { forceCreate: true, forceReason: force.reason } : {}) }, {
      onSuccess: (id) => { toast.success('Đã lưu khách hàng'); onClose(); if (!detail && typeof id === 'string') onCreated?.(id); },
      onError: (err) => {
        const d = duplicateInfo(err);
        if (d) { setDup(d); return; }
        if (!Object.keys(fieldErrors(err)).length) toast.error(errorMessage(err));
      },
    });
  };
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{detail ? `Sửa khách ${detail.customer.code}` : 'Thêm khách hàng'}</DialogTitle>
          <DialogDescription>Khách chỉ hiện với người phụ trách, quản lý của họ và Ban giám đốc / kế toán.</DialogDescription>
        </DialogHeader>
        <form className="contents" onSubmit={(e) => { e.preventDefault(); setDup(null); submit(); }}>
          <DialogBody className="grid gap-3">
          <FormField id="cu-name" label="Tên khách hàng *" required autoFocus maxLength={200} value={f.name} onChange={(e) => set('name', e.target.value)} error={errors.name} />
          <div className="grid grid-cols-2 gap-3">
            <SelectField id="cu-kind" label="Loại" value={f.kind} onChange={(v) => set('kind', (v ?? 'Company') as CustomerKind)}
              options={(Object.keys(CUSTOMER_KIND) as CustomerKind[]).map((k) => ({ value: k, label: CUSTOMER_KIND[k] }))} />
            <FormField id="cu-tax" label="Mã số thuế" maxLength={20} value={f.taxCode ?? ''} onChange={(e) => set('taxCode', e.target.value)} error={errors.taxCode} />
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <PhoneField id="cu-phone" label="Điện thoại" value={f.phone} onValueChange={(v) => set('phone', v)} error={errors.phone} />
            <FormField id="cu-email" label="Email" type="email" maxLength={200} value={f.email ?? ''} onChange={(e) => set('email', e.target.value)} error={errors.email} />
          </div>
          <FormField id="cu-addr" label="Địa chỉ" maxLength={300} value={f.address ?? ''} onChange={(e) => set('address', e.target.value)} error={errors.address} />
          <div className="grid grid-cols-2 gap-3">
            <FormField id="cu-src" label="Chi tiết nguồn" placeholder="Ghi chú thêm về nguồn…" maxLength={100} value={f.source ?? ''} onChange={(e) => set('source', e.target.value)} error={errors.source} />
            <SelectField id="cu-owner" label="Người phụ trách" allowEmpty emptyLabel="— Tôi —" value={f.ownerEmployeeId ?? null} onChange={(v) => set('ownerEmployeeId', v)}
              options={employees.map((e) => ({ value: e.id, label: `${e.fullName} (${e.code})` }))} error={errors.ownerEmployeeId} />
          </div>
          <AttributionFields value={attr} onChange={setAttr} errors={errors} required={!detail} />
          <FormField id="cu-note" label="Ghi chú" maxLength={2000} value={f.note ?? ''} onChange={(e) => set('note', e.target.value)} error={errors.note} />
          {detail && <label className="flex items-center gap-2 text-sm"><Checkbox checked={f.isActive ?? true} onCheckedChange={(c) => set('isActive', c === true)} /> Đang giao dịch (bỏ chọn = ngừng, ẩn khỏi danh sách)</label>}
          {dup && (
            <DuplicatePanel info={dup} touching={touch.isPending ? (touch.variables ?? null) : null} forcing={save.isPending} reasonError={errors.forceReason}
              onForce={(reason) => submit({ reason })}
              onTouch={(id) => touch.mutate(id, {
                onSuccess: (r) => { toast.success(r.merged ? 'Đã gộp vào lượt quay lại gần nhất' : 'Đã ghi lượt quay lại'); onClose(); onCreated?.(id); },
                onError: (err) => toast.error(errorMessage(err)),
              })} />
          )}
          </DialogBody>
          <DialogFooter><Button type="button" variant="outline" onClick={onClose}>Huỷ</Button><Button type="submit" loading={save.isPending} loadingText="Đang lưu…">Lưu</Button></DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
