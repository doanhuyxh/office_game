import { useNavigate } from '@tanstack/react-router';
import { Info, TriangleAlert } from 'lucide-react';
import { StatusBadge } from '@/components/common/StatusBadge';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/common/table';
import { Spinner } from '@/components/feedback/Spinner';
import { PATHS } from '@/config/paths';
import { formatDateTime, formatTime, todayVn, toVnDate } from '@/utils/date';
import { useYouTubeChannels } from '../../hooks/useYouTube';
import { SOCIAL_STATUS } from '../../utils/labels';
import { ytCompact, ytCount } from '../../utils/youtube';
import { YouTubeChannelAvatar } from '../youtube-channel-avatar';
import { YouTubeChannelFormDialog } from '../youtube-channel-form-dialog';
import { YouTubeNoKeyAlert } from '../youtube-no-key-alert';

/**
 * Sub-tab YouTube của Tài sản → MXH (HR — TEST-297; gọn lại TEST-300): kênh, người giữ (+ phòng ban), số liệu gộp một cột (viết gọn, rê chuột ra số
 * đầy đủ), giờ cập nhật (lỗi → chữ đỏ), trạng thái. Mô tả thu vào nút "i". Xem dạng thẻ: Mạng xã hội → YouTube (`/social/youtube`).
 * Bấm dòng → trang chi tiết kênh. Kênh đồng bộ lỗi → hộp cảnh báo đầu bảng + badge "Đồng bộ lỗi" (số liệu là của lần thành công gần nhất).
 */
export function YouTubeChannelsPanel({ creating, onCreatedClose }: { creating: boolean; onCreatedClose: () => void }) {
  const { data, isLoading } = useYouTubeChannels();
  const navigate = useNavigate();
  const rows = data?.items ?? [];
  const noKey = data ? !data.apiKeyConfigured : false;
  const broken = noKey ? [] : rows.filter((c) => c.status === 'Active' && c.syncError);
  const open = (id: string) => navigate({ to: PATHS.assetsYoutubeChannel, params: { channelId: id } });
  return (
    <section className="grid grid-cols-1 gap-3" data-testid="social-platform-youtube">
      <div className="flex items-center gap-1.5">
        <h2 className="text-base font-semibold">Kênh YouTube</h2>
        <span className="text-muted-foreground" title="Theo dõi ai đang giữ kênh nào, số liệu kênh và video. Dữ liệu công khai, tự đồng bộ mỗi 6 giờ. Không lưu mật khẩu Google."
          aria-label="Dữ liệu công khai, tự đồng bộ mỗi 6 giờ. Không lưu mật khẩu Google." role="img">
          <Info className="size-4" />
        </span>
      </div>
      {noKey && <YouTubeNoKeyAlert />}
      {broken.length > 0 && (
        <div className="grid gap-1 rounded-md border border-destructive/40 bg-destructive/10 p-3 text-sm" role="alert" data-testid="youtube-sync-broken">
          <p className="flex items-center gap-2 font-medium text-destructive"><TriangleAlert className="size-4 shrink-0" /> {broken.length} kênh đồng bộ lỗi</p>
          <p className="text-muted-foreground">{broken.map((c) => c.name).join(', ')}. Đang hiện số liệu của lần đồng bộ thành công gần nhất.</p>
        </div>
      )}
      <div className="rounded-xl border bg-card">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Kênh</TableHead><TableHead className="hidden md:table-cell">Người giữ</TableHead>
              <TableHead className="hidden md:table-cell">Số liệu</TableHead><TableHead className="hidden lg:table-cell">Cập nhật</TableHead>
              <TableHead>Trạng thái</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {isLoading && <TableRow><TableCell colSpan={5}><Spinner /></TableCell></TableRow>}
            {!isLoading && rows.length === 0 && (
              <TableRow><TableCell colSpan={5} className="py-8 text-center text-muted-foreground">Chưa có kênh YouTube nào. Bấm “Thêm kênh YouTube” để bắt đầu.</TableCell></TableRow>
            )}
            {rows.map((c) => (
              <TableRow key={c.id} className="cursor-pointer" tabIndex={0} onClick={() => open(c.id)} onKeyDown={(e) => e.key === 'Enter' && open(c.id)}
                data-testid="youtube-row">
                <TableCell className="max-w-[20rem]">
                  <div className="flex items-center gap-3">
                    <YouTubeChannelAvatar url={c.thumbnailUrl} name={c.title ?? c.name} />
                    <div className="min-w-0">
                      <div className="truncate font-medium">{c.name}</div>
                      <div className="truncate text-xs text-muted-foreground">{noKey || !c.handle ? `ID ${c.channelId}` : c.handle}</div>
                      <div className="truncate text-xs text-muted-foreground md:hidden">
                        {c.holderName ?? 'Chưa giao'}{noKey || c.videoCount == null ? '' : ` · ${ytCount(c.videoCount)} video`}
                      </div>
                    </div>
                  </div>
                </TableCell>
                <TableCell className="hidden md:table-cell">
                  {c.holderName
                    ? <div><div>{c.holderName} <span className="text-xs text-muted-foreground">({c.holderCode})</span></div>
                      {c.ownerDepartmentName && <div className="text-xs text-muted-foreground">{c.ownerDepartmentName}</div>}</div>
                    : <span className="text-muted-foreground">Chưa bàn giao</span>}
                </TableCell>
                <TableCell className="hidden tabular-nums md:table-cell">
                  {noKey ? <span className="text-muted-foreground">Chưa có khoá</span> : (
                    <div>
                      <div title={ytCount(c.subscriberCount)}>{c.subscriberCount == null && c.syncedAt ? 'Ẩn' : ytCompact(c.subscriberCount)} đăng ký</div>
                      <div className="text-xs text-muted-foreground">
                        <span title={ytCount(c.viewCount)}>{ytCompact(c.viewCount)} lượt xem</span> · {ytCount(c.videoCount)} video
                      </div>
                    </div>
                  )}
                </TableCell>
                <TableCell className={`hidden lg:table-cell ${!noKey && c.syncError ? 'text-destructive' : 'text-muted-foreground'}`} title={c.syncError ?? undefined}>
                  {c.syncedAt ? `${!noKey && c.syncError ? 'Lỗi · ' : ''}${toVnDate(c.syncedAt) === todayVn() ? `${formatTime(c.syncedAt)} hôm nay` : formatDateTime(c.syncedAt)}` : '—'}
                </TableCell>
                <TableCell>
                  {!noKey && c.status === 'Active' && c.syncError
                    ? <StatusBadge tone="danger">Đồng bộ lỗi</StatusBadge>
                    : <StatusBadge tone={SOCIAL_STATUS[c.status].tone}>{SOCIAL_STATUS[c.status].label}</StatusBadge>}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
      <YouTubeChannelFormDialog open={creating} onOpenChange={(o) => !o && onCreatedClose()} apiKeyConfigured={!noKey}
        onSaved={(id) => open(id)} />
    </section>
  );
}
