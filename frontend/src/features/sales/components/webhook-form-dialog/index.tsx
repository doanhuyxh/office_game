import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/common/button';
import { Checkbox } from '@/components/common/checkbox';
import { Dialog, DialogBody, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/common/dialog';
import { FormField } from '@/components/common/FormField';
import { SelectField } from '@/components/common/SelectField';
import { useEmployees } from '@/features/employees';
import { errorMessage, fieldErrors } from '@/utils/errors';
import { salesApi } from '../../api/sales.api';
import { useSalesMutation } from '../../hooks/useSales';
import type { AcquisitionChannel, IInboundWebhook, IInboundWebhookRequest, IInboundWebhookSecret } from '../../types/sales.types';
import { CHANNEL, PLATFORM } from '../../utils/labels';

const empty: IInboundWebhookRequest = { name: '', channel: null, ownerEmployeeId: null, platform: null, source: '', campaign: '', isActive: true };

/** Tạo / sửa kết nối webhook. Tạo xong → trả khoá (hiện một lần) qua `onCreated`. Quyền giao người phụ trách kiểm ở BE. */
export function WebhookFormDialog({ open, webhook, onClose, onCreated }: {
  open: boolean; webhook?: IInboundWebhook | null; onClose: () => void; onCreated: (r: IInboundWebhookSecret) => void;
}) {
  const [f, setF] = useState<IInboundWebhookRequest>(empty);
  const employees = useEmployees().data ?? [];
  const save = useSalesMutation((b: IInboundWebhookRequest) =>
    webhook ? salesApi.updateWebhook(webhook.id, b).then(() => null) : salesApi.createWebhook(b));
  useEffect(() => {
    if (!open) return;
    save.reset();
    setF(webhook ? {
      name: webhook.name, channel: webhook.channel, ownerEmployeeId: webhook.ownerEmployeeId, platform: webhook.platform,
      source: webhook.source ?? '', campaign: webhook.campaign ?? '', isActive: webhook.isActive,
    } : empty);
    /* eslint-disable-next-line react-hooks/exhaustive-deps */
  }, [open, webhook?.id]);
  const errors = fieldErrors(save.error);
  const set = <K extends keyof IInboundWebhookRequest>(k: K, v: IInboundWebhookRequest[K]) => setF((x) => ({ ...x, [k]: v }));
  const submit = () => save.mutate({ ...f, ownerEmployeeId: f.ownerEmployeeId || null }, {
    onSuccess: (r) => {
      onClose();
      if (r) onCreated(r);
      else toast.success('Đã lưu webhook');
    },
    onError: (err) => { if (!Object.keys(fieldErrors(err)).length) toast.error(errorMessage(err)); },
  });
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{webhook ? `Sửa webhook "${webhook.name}"` : 'Tạo webhook nhận khách'}</DialogTitle>
          <DialogDescription>Mỗi hệ thống gửi (form website, Zapier, Make…) nên dùng một kết nối riêng để dễ theo dõi và thu hồi.</DialogDescription>
        </DialogHeader>
        <form className="contents" onSubmit={(e) => { e.preventDefault(); submit(); }}>
          <DialogBody className="grid gap-3">
          <FormField id="wh-name" label="Tên kết nối *" placeholder="vd: Form liên hệ website" required autoFocus maxLength={100} value={f.name}
            onChange={(e) => set('name', e.target.value)} error={errors.name} />
          <SelectField id="wh-owner" label="Người phụ trách khách mới" allowEmpty emptyLabel="— Tôi —" value={f.ownerEmployeeId ?? null}
            onChange={(v) => set('ownerEmployeeId', v)} options={employees.map((e) => ({ value: e.id, label: `${e.fullName} (${e.code})` }))} error={errors.ownerEmployeeId} />
          <p className="-mt-1 text-xs text-muted-foreground">Giá trị nguồn mặc định — dùng khi dữ liệu gửi lên bỏ trống.</p>
          <div className="grid gap-3 sm:grid-cols-2">
            <SelectField id="wh-channel" label="Kênh *" placeholder="Chọn kênh" value={f.channel} onChange={(v) => set('channel', (v || null) as AcquisitionChannel | null)}
              options={(Object.keys(CHANNEL) as AcquisitionChannel[]).map((k) => ({ value: k, label: CHANNEL[k] }))} error={errors.channel} />
            <SelectField id="wh-platform" label="Nền tảng" allowEmpty value={f.platform ?? null} onChange={(v) => set('platform', v)}
              options={Object.entries(PLATFORM).map(([value, label]) => ({ value, label }))} error={errors.platform} />
            <FormField id="wh-source" label="Nguồn (utm_source)" maxLength={100} value={f.source ?? ''} onChange={(e) => set('source', e.target.value)} error={errors.source} />
            <FormField id="wh-campaign" label="Chiến dịch" maxLength={200} value={f.campaign ?? ''} onChange={(e) => set('campaign', e.target.value)} error={errors.campaign} />
          </div>
          {webhook && (
            <label className="flex items-center gap-2 text-sm">
              <Checkbox checked={f.isActive} onCheckedChange={(c) => set('isActive', c === true)} /> Đang nhận dữ liệu (bỏ chọn = tạm dừng, hệ thống gửi nhận lỗi 409)
            </label>
          )}
          </DialogBody>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>Huỷ</Button>
            <Button type="submit" loading={save.isPending} loadingText="Đang lưu…">{webhook ? 'Lưu' : 'Tạo webhook'}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
