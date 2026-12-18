import { useState } from 'react';
import { TriangleAlert } from 'lucide-react';
import { Button } from '@/components/common/button';
import { FormField } from '@/components/common/FormField';
import type { IDuplicateInfo } from '../../utils/duplicate';

/**
 * Báo trùng SĐT / email khi tạo khách (TEST-322). Khách được xem → ghi lượt quay lại cho khách đó; khách người khác phụ trách → chỉ báo "đã có khách"
 * (BE đã ghi lượt + báo người phụ trách). Vẫn tạo khách mới → bắt buộc lý do, khách mới mang nhãn "Có thể trùng".
 */
export function DuplicatePanel({ info, touching, forcing, reasonError, onTouch, onForce }: {
  info: IDuplicateInfo; touching: string | null; forcing: boolean; reasonError?: string;
  onTouch: (customerId: string) => void; onForce: (reason: string) => void;
}) {
  const [force, setForce] = useState(false);
  const [reason, setReason] = useState('');
  return (
    <div className="grid gap-3 rounded-md border border-warning/40 bg-warning/10 p-3 text-sm" role="alert">
      <div className="flex gap-2">
        <TriangleAlert className="mt-0.5 size-4 shrink-0 text-warning" />
        <div className="grid gap-1">
          <p className="font-medium">{info.message}</p>
          {info.hidden && <p className="text-muted-foreground">Đã ghi nhận lượt quay lại và báo người phụ trách khách đó.</p>}
        </div>
      </div>
      {info.duplicates.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {info.duplicates.map((d) => (
            <Button key={d.id} type="button" size="sm" variant="outline" loading={touching === d.id} loadingText="Đang ghi…" onClick={() => onTouch(d.id)}>
              Ghi lượt quay lại cho {d.code} ({d.name})
            </Button>
          ))}
        </div>
      )}
      {!force ? (
        <div><Button type="button" size="sm" variant="ghost" onClick={() => setForce(true)}>Vẫn tạo khách mới…</Button></div>
      ) : (
        <div className="grid gap-2">
          <FormField id="cu-force-reason" label="Lý do vẫn tạo khách mới *" maxLength={500} autoFocus value={reason}
            placeholder="Vd: cùng SĐT tổng đài nhưng là công ty khác" onChange={(e) => setReason(e.target.value)} error={reasonError} />
          <div><Button type="button" size="sm" loading={forcing} loadingText="Đang tạo…" onClick={() => onForce(reason)}>Tạo khách mới</Button></div>
        </div>
      )}
    </div>
  );
}
