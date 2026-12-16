import { useNavigate } from '@tanstack/react-router';
import { TriangleAlert } from 'lucide-react';
import { StatusBadge } from '@/components/common/StatusBadge';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/common/table';
import { Spinner } from '@/components/feedback/Spinner';
import { PATHS } from '@/config/paths';
import { useYouTubeChannels } from '../../hooks/useYouTube';
import { SOCIAL_STATUS } from '../../utils/labels';
import { ytCount } from '../../utils/youtube';
import { YouTubeChannelAvatar } from '../youtube-channel-avatar';
import { YouTubeChannelFormDialog } from '../youtube-channel-form-dialog';
import { YouTubeNoKeyAlert } from '../youtube-no-key-alert';

/**
 * Sub-tab YouTube của Tài sản → MXH (HR — TEST-297): kênh, người giữ, số liệu (đăng ký / lượt xem / video), phòng ban, trạng thái.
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
      <h2 className="text-base font-semibold">Kênh YouTube</h2>
      <p className="text-sm text-muted-foreground">
        Theo dõi ai đang giữ kênh nào, số liệu kênh và video. Dữ liệu công khai, tự đồng bộ mỗi 6 giờ. Không lưu mật khẩu Google.
      </p>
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
              <TableHead className="hidden text-right md:table-cell">Đăng ký</TableHead><TableHead className="hidden text-right lg:table-cell">Lượt xem</TableHead>
              <TableHead className="hidden text-right md:table-cell">Video</TableHead><TableHead className="hidden lg:table-cell">Phòng ban</TableHead>
              <TableHead>Trạng thái</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {isLoading && <TableRow><TableCell colSpan={7}><Spinner /></TableCell></TableRow>}
            {!isLoading && rows.length === 0 && (
              <TableRow><TableCell colSpan={7} className="py-8 text-center text-muted-foreground">Chưa có kênh YouTube nào. Bấm “Thêm kênh YouTube” để bắt đầu.</TableCell></TableRow>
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
                  {c.holderName ? <>{c.holderName} <span className="text-xs text-muted-foreground">({c.holderCode})</span></> : <span className="text-muted-foreground">—</span>}
                </TableCell>
                <TableCell className="hidden text-right tabular-nums md:table-cell">
                  {noKey ? '—' : c.subscriberCount == null && c.syncedAt ? <span className="text-muted-foreground">Ẩn</span> : ytCount(c.subscriberCount)}
                </TableCell>
                <TableCell className="hidden text-right tabular-nums lg:table-cell">{noKey ? '—' : ytCount(c.viewCount)}</TableCell>
                <TableCell className="hidden text-right tabular-nums md:table-cell">{noKey ? '—' : ytCount(c.videoCount)}</TableCell>
                <TableCell className="hidden lg:table-cell">{c.ownerDepartmentName ?? '—'}</TableCell>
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
