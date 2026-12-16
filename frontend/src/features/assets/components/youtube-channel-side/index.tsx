import { useState } from 'react';
import { UserPlus } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/common/button';
import { confirmDialog } from '@/components/common/confirm-dialog';
import { FormField } from '@/components/common/FormField';
import { SearchSelectField } from '@/components/common/SearchSelectField';
import { useEmployees } from '@/features/employees';
import { formatDate } from '@/utils/date';
import { errorMessage, fieldErrors } from '@/utils/errors';
import { youtubeApi } from '../../api/youtube.api';
import { useAssetMutation } from '../../hooks/useAssets';
import type { IYouTubeChannelDetail } from '../../types/youtube.types';
import { employeeOptions } from '../../utils/labels';

const card = 'grid content-start gap-3 rounded-xl border bg-card p-4';

/** Cột phải trang kênh YouTube (TEST-297): người giữ (HR: bàn giao / thu hồi), thông tin quản lý, lịch sử bàn giao (chỉ HR). */
export function YouTubeChannelSide({ detail: d }: { detail: IYouTubeChannelDetail }) {
  const c = d.channel;
  const hr = d.canManage;
  return (
    <aside className="grid content-start gap-4" data-testid="youtube-channel-side">
      <section className={card}>
        <h3 className="text-sm font-semibold">Người giữ</h3>
        {c.holderEmployeeId ? (
          <>
            <div className="text-sm" data-testid="youtube-holder">
              <b className="font-medium">{c.holderName}</b> <span className="text-muted-foreground">({c.holderCode})</span>
              {d.holderSince && <div className="text-xs text-muted-foreground">Giữ từ {formatDate(d.holderSince)}</div>}
            </div>
            {hr && <ReturnButton detail={d} />}
          </>
        ) : c.status === 'Active'
          ? (hr ? <AssignForm channelId={c.id} /> : <p className="text-sm text-muted-foreground">Chưa giao cho ai.</p>)
          : <p className="text-sm text-muted-foreground">Kênh đã ngừng dùng.</p>}
      </section>
      <section className={card}>
        <h3 className="text-sm font-semibold">Thông tin quản lý</h3>
        <dl className="grid gap-2 text-sm [&_dt]:text-xs [&_dt]:text-muted-foreground">
          <div><dt>Phòng ban</dt><dd>{c.ownerDepartmentName ?? '—'}</dd></div>
          <div><dt>Email quản trị</dt><dd className="break-all">{d.loginHint ?? '—'}</dd></div>
          {d.publishedAt && <div><dt>Ngày tạo kênh</dt><dd className="tabular-nums">{formatDate(d.publishedAt)}</dd></div>}
          <div><dt>ID kênh</dt><dd className="font-mono text-xs break-all">{c.channelId}</dd></div>
          {hr && d.note && <div><dt>Ghi chú</dt><dd className="whitespace-pre-line">{d.note}</dd></div>}
        </dl>
      </section>
      {hr && (
        <section className={card} data-testid="youtube-history">
          <h3 className="text-sm font-semibold">Lịch sử bàn giao</h3>
          {d.history.length === 0 ? <p className="text-sm text-muted-foreground">Chưa có lần bàn giao nào.</p> : (
            <ul className="grid gap-2 text-sm">
              {d.history.map((h) => (
                <li key={h.id}>
                  <b className="font-medium">{h.employeeName}</b> <span className="text-xs text-muted-foreground">({h.employeeCode})</span>
                  <div className="text-xs text-muted-foreground tabular-nums">
                    {formatDate(h.assignedAt)} → {h.returnedAt ? formatDate(h.returnedAt) : 'nay'}{h.assignedByName ? ` · giao bởi ${h.assignedByName}` : ''}
                  </div>
                  {h.assignNote && <div className="text-xs text-muted-foreground">{h.assignNote}</div>}
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
    </aside>
  );
}

function ReturnButton({ detail: d }: { detail: IYouTubeChannelDetail }) {
  const giveBack = useAssetMutation(() => youtubeApi.return(d.channel.id));
  return (
    <Button size="sm" variant="outline" data-testid="youtube-return" onClick={async () => {
      if (!(await confirmDialog({
        title: `Thu hồi ${d.channel.name} từ ${d.channel.holderName}?`, destructive: true, confirmText: 'Thu hồi',
        description: 'Người này không xem số liệu và video của kênh trên OfficeHub được nữa.',
        onConfirm: () => giveBack.mutateAsync(undefined),
      }))) return;
      toast.success('Đã thu hồi kênh');
    }}>Thu hồi</Button>
  );
}

function AssignForm({ channelId }: { channelId: string }) {
  const employees = useEmployees();
  const [employeeId, setEmployeeId] = useState<string | null>(null);
  const [note, setNote] = useState('');
  const assign = useAssetMutation(() => youtubeApi.assign(channelId, employeeId!, note.trim() || null));
  const errors = fieldErrors(assign.error);
  return (
    <form className="grid gap-3" data-testid="youtube-assign" onSubmit={(e) => {
      e.preventDefault();
      assign.mutate(undefined, {
        onSuccess: () => { toast.success('Đã bàn giao kênh'); setEmployeeId(null); setNote(''); },
        onError: (x) => !Object.keys(fieldErrors(x)).length && toast.error(errorMessage(x)),
      });
    }}>
      <p className="text-sm text-muted-foreground">Chưa giao cho ai.</p>
      <SearchSelectField id="yt-emp" label="Nhân viên *" value={employeeId} onChange={setEmployeeId} options={employeeOptions(employees.data)} error={errors.employeeId} />
      <FormField id="yt-assign-note" label="Ghi chú" value={note} error={errors.note} onChange={(e) => setNote(e.target.value)} />
      <Button type="submit" size="sm" loading={assign.isPending} disabled={!employeeId}><UserPlus /> Bàn giao</Button>
    </form>
  );
}
