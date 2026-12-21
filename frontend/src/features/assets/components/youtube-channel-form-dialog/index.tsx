import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/common/button';
import { Dialog, DialogBody, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/common/dialog';
import { FormField } from '@/components/common/FormField';
import { Label } from '@/components/common/label';
import { SelectField } from '@/components/common/SelectField';
import { Textarea } from '@/components/common/textarea';
import { departmentOptions, useDepartments } from '@/features/employees';
import { errorMessage, fieldErrors } from '@/utils/errors';
import { youtubeApi } from '../../api/youtube.api';
import { useAssetMutation } from '../../hooks/useAssets';
import type { IYouTubeChannelDetail, IYouTubeChannelRequest } from '../../types/youtube.types';

const empty = (): IYouTubeChannelRequest => ({ channel: '', name: '', loginHint: null, ownerDepartmentId: null, note: null });

/**
 * Thêm / sửa kênh YouTube (HR — TEST-297). Nhập link kênh, @handle hoặc ID (chưa có khoá YouTube → chỉ ID `UC…`); back-end tra ID kênh, không tải
 * link người dùng nhập. Đổi sang kênh khác → back-end xoá số liệu + video kênh cũ rồi đồng bộ lại.
 */
export function YouTubeChannelFormDialog({ open, onOpenChange, detail, apiKeyConfigured, onSaved }: {
  open: boolean; onOpenChange: (o: boolean) => void; detail?: IYouTubeChannelDetail | null; apiKeyConfigured: boolean; onSaved?: (id: string) => void;
}) {
  const { data: departments = [] } = useDepartments();
  const [form, setForm] = useState<IYouTubeChannelRequest>(empty);
  const c = detail?.channel;
  const save = useAssetMutation((b: IYouTubeChannelRequest) => youtubeApi.save(c?.id, b));
  useEffect(() => {
    if (!open) return;
    save.reset();
    setForm(c && detail ? {
      channel: apiKeyConfigured && c.handle ? c.handle : c.channelId, name: c.name, loginHint: detail.loginHint, ownerDepartmentId: c.ownerDepartmentId,
      note: detail.note,
    } : empty());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, c?.id]);
  const set = <K extends keyof IYouTubeChannelRequest>(k: K, v: IYouTubeChannelRequest[K]) => setForm((f) => ({ ...f, [k]: v }));
  const errors = fieldErrors(save.error);
  const hint = !apiKeyConfigured ? 'Chưa có khoá YouTube nên chỉ nhận ID bắt đầu bằng UC.'
    : c ? 'Đổi sang kênh khác sẽ xoá số liệu và video của kênh cũ.' : 'Tên, ảnh và số liệu kênh được lấy tự động từ YouTube.';
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg" data-testid="youtube-form">
        <DialogHeader>
          <DialogTitle>{c ? 'Sửa kênh YouTube' : 'Thêm kênh YouTube'}</DialogTitle>
          <DialogDescription>Chỉ đọc dữ liệu công khai của kênh. Không nhập mật khẩu Google.</DialogDescription>
        </DialogHeader>
        <form className="contents" autoComplete="off" onSubmit={(e) => {
          e.preventDefault();
          save.mutate({ ...form, channel: form.channel.trim(), name: form.name.trim() }, {
            onSuccess: (d) => {
              const ch = d.channel;
              if (ch.syncError && d.apiKeyConfigured) toast.warning(`Đã lưu kênh, nhưng đồng bộ lỗi: ${ch.syncError}`);
              else toast.success(c ? 'Đã lưu kênh' : ch.videoCount != null ? `Đã thêm kênh · ${ch.videoCount} video` : 'Đã thêm kênh');
              onOpenChange(false);
              onSaved?.(ch.id);
            },
            onError: (x) => !Object.keys(fieldErrors(x)).length && toast.error(errorMessage(x)),
          });
        }}>
          <DialogBody className="grid gap-4">
            <FormField id="yt-channel" label={apiKeyConfigured ? 'Link kênh, @handle hoặc ID kênh *' : 'ID kênh *'} value={form.channel} error={errors.channel}
              placeholder={apiKeyConfigured ? 'https://www.youtube.com/@tenkenh' : 'UC…'} hint={hint} spellCheck={false}
              onChange={(e) => set('channel', e.target.value)} />
            <FormField id="yt-name" label="Tên gọi nội bộ *" value={form.name} error={errors.name} placeholder="Kênh truyền thông chính"
              onChange={(e) => set('name', e.target.value)} />
            <FormField id="yt-login" label="Email quản trị" value={form.loginHint ?? ''} error={errors.loginHint}
              hint="Để biết tài khoản nào quản lý kênh. Không nhập mật khẩu." onChange={(e) => set('loginHint', e.target.value || null)} />
            <SelectField id="yt-dept" label="Phòng ban" value={form.ownerDepartmentId} onChange={(v) => set('ownerDepartmentId', v)} allowEmpty
              emptyLabel="Không chọn" options={departmentOptions(departments)} error={errors.ownerDepartmentId} />
            <div className="grid gap-2">
              <Label htmlFor="yt-note">Ghi chú</Label>
              <Textarea id="yt-note" rows={2} value={form.note ?? ''} aria-invalid={!!errors.note} onChange={(e) => set('note', e.target.value || null)} />
              {errors.note && <p className="text-xs text-destructive">{errors.note}</p>}
            </div>
          </DialogBody>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>Huỷ</Button>
            <Button type="submit" loading={save.isPending} loadingText="Đang tra kênh…">{c ? 'Lưu' : 'Thêm kênh'}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
