import { useState } from 'react';
import { toast } from 'sonner';
import { Plus } from 'lucide-react';
import { Button } from '@/components/common/button';
import { FormField } from '@/components/common/FormField';
import { formatDateTime } from '@/utils/date';
import { errorMessage, fieldErrors } from '@/utils/errors';
import { salesApi } from '../../api/sales.api';
import { useSalesMutation } from '../../hooks/useSales';
import type { IAttributionInput, ICustomerDetail, ICustomerTouch } from '../../types/sales.types';
import { CHANNEL, PLATFORM } from '../../utils/labels';
import { AttributionFields } from '../attribution-fields';

const via = (t: ICustomerTouch) => {
  const a = t.attribution;
  if (!a) return '—';
  return [CHANNEL[a.channel] ?? a.channel, a.platform && (PLATFORM[a.platform] ?? a.platform), a.source, a.campaign].filter(Boolean).join(' · ');
};

/** Lượt khách đến (TEST-322): nguồn lần đầu + mỗi lần quay lại; lượt cùng kênh / nguồn / chiến dịch trong 24 giờ gộp làm một (×n). */
export function CustomerTouches({ d }: { d: ICustomerDetail }) {
  const [open, setOpen] = useState(false);
  const [attr, setAttr] = useState<IAttributionInput>({});
  const [note, setNote] = useState('');
  const save = useSalesMutation(() => salesApi.addTouch(d.customer.id, { attribution: attr, note: note || null }));
  const errors = fieldErrors(save.error);
  const touches = d.touches ?? [];
  return (
    <section className="grid gap-2" data-testid="customer-touches">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-sm font-semibold">Lượt đến ({touches.length})</h3>
        {d.canEdit && !open && (
          <Button size="sm" variant="outline" onClick={() => { save.reset(); setAttr({}); setNote(''); setOpen(true); }}><Plus /> Ghi lượt quay lại</Button>
        )}
      </div>
      {open && (
        <form className="grid gap-3 rounded-lg border p-3" onSubmit={(e) => {
          e.preventDefault();
          save.mutate(undefined, {
            onSuccess: (r) => { toast.success(r.merged ? 'Đã gộp vào lượt gần nhất (cùng nguồn trong 24 giờ)' : 'Đã ghi lượt quay lại'); setOpen(false); },
            onError: (err) => !Object.keys(fieldErrors(err)).length && toast.error(errorMessage(err)),
          });
        }}>
          <AttributionFields value={attr} onChange={setAttr} errors={errors} required />
          <FormField id="touch-note" label="Ghi chú" maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} error={errors.note} />
          <div className="flex justify-end gap-2">
            <Button type="button" size="sm" variant="outline" onClick={() => setOpen(false)}>Huỷ</Button>
            <Button type="submit" size="sm" loading={save.isPending} loadingText="Đang lưu…">Lưu</Button>
          </div>
        </form>
      )}
      {touches.length === 0 ? <p className="text-sm text-muted-foreground">Chưa có lượt đến</p> : (
        <ul className="grid gap-1.5 text-sm">
          {touches.map((t) => (
            <li key={t.id} className="grid gap-0.5 rounded-md border px-3 py-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-medium">{via(t)}{t.count > 1 && <span className="ml-1 text-muted-foreground">×{t.count}</span>}</span>
                <span className="text-xs text-muted-foreground">{formatDateTime(t.at)}{t.count > 1 && ` → ${formatDateTime(t.lastAt)}`}</span>
              </div>
              {(t.createdByName || t.note) && (
                <div className="text-xs text-muted-foreground">{[t.createdByName && `Ghi bởi ${t.createdByName}`, t.note].filter(Boolean).join(' — ')}</div>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
