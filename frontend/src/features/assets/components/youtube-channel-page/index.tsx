import { useState } from 'react';
import { Link, useParams } from '@tanstack/react-router';
import { ArrowLeft, ExternalLink, Pause, Pencil, Play, RefreshCw, TriangleAlert } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/common/button';
import { confirmDialog } from '@/components/common/confirm-dialog';
import { StatusBadge } from '@/components/common/StatusBadge';
import { PageHeader, PageToolbar } from '@/components/layout/PageHeader';
import { Spinner } from '@/components/feedback/Spinner';
import { PATHS } from '@/config/paths';
import { useTabParam } from '@/hooks/useTabParam';
import { formatDate, formatDateTime, formatTime } from '@/utils/date';
import { errorMessage } from '@/utils/errors';
import { youtubeApi } from '../../api/youtube.api';
import { useAssetMutation } from '../../hooks/useAssets';
import { useYouTubeChannel } from '../../hooks/useYouTube';
import { SOCIAL_STATUS } from '../../utils/labels';
import { ytCount, ytGrowth } from '../../utils/youtube';
import { YouTubeChannelAvatar } from '../youtube-channel-avatar';
import { YouTubeChannelFormDialog } from '../youtube-channel-form-dialog';
import { YouTubeChannelSide } from '../youtube-channel-side';
import { YouTubeNoKeyAlert } from '../youtube-no-key-alert';
import { YouTubeGrowthChart } from '../youtube-growth-chart';
import { YouTubeVideoList } from '../youtube-video-list';
import { YouTubeVideoSheet } from '../youtube-video-sheet';

/**
 * Chi tiết kênh YouTube (`/assets/youtube/$channelId`, TEST-297): thông tin + số liệu kênh, giờ đồng bộ, lỗi đồng bộ, link YouTube, danh sách video
 * (tìm / sắp xếp / phân trang ở back-end), sheet chi tiết video nhớ trên URL `?video=`. HR thêm: sửa, bàn giao / thu hồi, ngừng dùng, lịch sử giữ.
 * Người giữ vào từ tab "Của tôi" (không có nút quản lý); người khác → 404 từ API.
 */
export function YouTubeChannelPage() {
  const { channelId } = useParams({ strict: false }) as { channelId: string };
  const detail = useYouTubeChannel(channelId);
  const [video, setVideo] = useTabParam('', undefined, { param: 'video' });
  const [editing, setEditing] = useState(false);
  const sync = useAssetMutation(() => youtubeApi.sync(channelId));
  const setStatus = useAssetMutation((s: 'Active' | 'Disabled') => youtubeApi.setStatus(channelId, s));
  const d = detail.data;
  const hr = !!d?.canManage;
  const back = (
    <Button asChild size="sm" variant="ghost">
      {hr ? <Link to={PATHS.assets} search={{ tab: 'social', platform: 'youtube' }}><ArrowLeft /> Kênh YouTube</Link>
        : <Link to={PATHS.assets} search={{ tab: 'mine' }}><ArrowLeft /> Của tôi</Link>}
    </Button>
  );

  if (detail.isLoading) return <Spinner />;
  if (!d) {
    return (
      <div className="grid gap-4">
        <PageHeader title="Kênh YouTube" />
        <PageToolbar>{back}</PageToolbar>
        <p className="rounded-xl border bg-card p-6 text-center text-sm text-muted-foreground" data-testid="youtube-channel-missing">
          {errorMessage(detail.error, 'Không tìm thấy kênh hoặc bạn không có quyền xem kênh này.')}
        </p>
      </div>
    );
  }

  const c = d.channel;
  const active = c.status === 'Active';
  const noKey = !d.apiKeyConfigured;
  const syncing = d.syncing || sync.isPending;
  return (
    <div className="grid gap-4" data-testid="youtube-channel-page">
      <PageHeader title={`Kênh YouTube ${c.name}`} />
      <PageToolbar
        actions={<>
          {(d.canSync || noKey) && (
            <Button size="sm" variant="outline" loading={syncing} disabled={noKey || !active} data-testid="youtube-sync" onClick={async () => {
              try {
                const r = await sync.mutateAsync(undefined);
                if (r.channel.syncError) toast.error(r.channel.syncError);
                else toast.success(`Đã đồng bộ ${ytCount(r.channel.videoCount)} video`);
              } catch (e) { toast.error(errorMessage(e)); }
            }}><RefreshCw /> Đồng bộ</Button>
          )}
          {hr && <Button size="sm" variant="outline" onClick={() => setEditing(true)} data-testid="youtube-edit"><Pencil /> Sửa</Button>}
          {hr && (active
            ? <Button size="sm" variant="outline" onClick={async () => {
              if (c.holderEmployeeId) { toast.error('Phải thu hồi kênh trước khi ngừng dùng'); return; }
              if (!(await confirmDialog({
                title: `Ngừng dùng ${c.name}?`, destructive: true, confirmText: 'Ngừng dùng',
                description: 'Kênh không được đồng bộ nữa và không bàn giao được. Số liệu, video đã có vẫn giữ. Có thể dùng lại sau.',
                onConfirm: () => setStatus.mutateAsync('Disabled'),
              }))) return;
              toast.success('Đã ngừng dùng kênh');
            }}><Pause /> Ngừng dùng</Button>
            : <Button size="sm" variant="outline" loading={setStatus.isPending}
              onClick={() => setStatus.mutate('Active', { onSuccess: () => toast.success('Đã dùng lại kênh'), onError: (x) => toast.error(errorMessage(x)) })}>
              <Play /> Dùng lại</Button>)}
        </>}
      >{back}</PageToolbar>

      {noKey && <YouTubeNoKeyAlert />}
      {!noKey && c.syncError && (
        <div className="grid gap-1 rounded-md border border-destructive/40 bg-destructive/10 p-3 text-sm" role="alert" data-testid="youtube-sync-error">
          <p className="flex items-center gap-2 font-medium text-destructive"><TriangleAlert className="size-4 shrink-0" /> Lần đồng bộ gần nhất bị lỗi</p>
          <p className="text-muted-foreground">
            {c.syncError}.{' '}
            {c.syncedAt ? `Số liệu bên dưới là của ${formatDateTime(c.syncedAt)}.` : 'Chưa đồng bộ thành công lần nào.'}
          </p>
        </div>
      )}

      <section className="rounded-xl border bg-card" data-testid="youtube-channel-head">
        <div className="flex items-start gap-4 p-4">
          <YouTubeChannelAvatar url={c.thumbnailUrl} name={c.title ?? c.name} className="size-16 text-xl" />
          <div className="grid min-w-0 gap-1">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-lg font-semibold" data-testid="youtube-channel-name">{c.name}</h2>
              <StatusBadge tone={SOCIAL_STATUS[c.status].tone}>{SOCIAL_STATUS[c.status].label}</StatusBadge>
            </div>
            <p className="text-sm text-muted-foreground">
              {noKey || !c.title ? `ID ${c.channelId}` : [c.title, c.handle].filter(Boolean).join(' · ')}
            </p>
            {!noKey && d.description && <p className="line-clamp-3 text-sm whitespace-pre-line wrap-break-word">{d.description}</p>}
            <a href={d.url} target="_blank" rel="noopener noreferrer" className="inline-flex w-fit items-center gap-1 text-sm font-medium text-primary hover:underline">
              Mở trên YouTube <ExternalLink className="size-3.5" />
            </a>
          </div>
        </div>
        {!noKey && (
          <dl className="grid grid-cols-2 border-t md:grid-cols-4 [&>div]:grid [&>div]:content-start [&>div]:gap-0.5 [&>div]:p-4" data-testid="youtube-channel-stats">
            <div className="border-r border-b md:border-b-0"><dt className="text-sm text-muted-foreground">Người đăng ký</dt>
              <dd className="text-lg font-semibold tabular-nums">{c.subscriberCount == null && c.syncedAt ? 'Kênh ẩn' : ytCount(c.subscriberCount)}</dd>
              <Growth n={c.subscriberGrowth7d} /></div>
            <div className="border-b md:border-r md:border-b-0"><dt className="text-sm text-muted-foreground">Tổng lượt xem</dt>
              <dd className="text-lg font-semibold tabular-nums">{ytCount(c.viewCount)}</dd>
              <Growth n={c.viewGrowth7d} /></div>
            <div className="border-r"><dt className="text-sm text-muted-foreground">Video</dt>
              <dd className="text-lg font-semibold tabular-nums">{ytCount(c.videoCount)}</dd>
              <Growth n={c.videoGrowth7d} /></div>
            <div><dt className="text-sm text-muted-foreground">Đồng bộ lúc</dt>
              <dd className="text-lg font-semibold tabular-nums">{c.syncedAt ? formatTime(c.syncedAt) : '—'}</dd>
              {c.syncedAt && <dd className="text-xs text-muted-foreground tabular-nums">{formatDate(c.syncedAt)}</dd>}</div>
          </dl>
        )}
      </section>

      {!noKey && <YouTubeGrowthChart channelId={c.id} />}

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_18rem]">
        <section className="grid min-w-0 content-start gap-3">
          <h2 className="text-base font-semibold">Video</h2>
          {noKey
            ? <p className="rounded-xl border bg-card p-6 text-center text-sm text-muted-foreground">Chưa có video. Cần khoá YouTube để đồng bộ.</p>
            : <YouTubeVideoList channelId={c.id} onOpen={setVideo} />}
        </section>
        <YouTubeChannelSide detail={d} />
      </div>

      <YouTubeVideoSheet channelId={c.id} videoId={video || null} onClose={() => setVideo('')} />
      {hr && <YouTubeChannelFormDialog open={editing} onOpenChange={setEditing} detail={d} apiKeyConfigured={d.apiKeyConfigured} />}
    </div>
  );
}

/** Mức tăng 7 ngày dưới một ô số liệu (TEST-301); chưa đủ lịch sử → không hiện. */
function Growth({ n }: { n: number | null }) {
  const g = ytGrowth(n);
  if (!g) return null;
  return <dd className={`text-xs tabular-nums ${n! < 0 ? 'text-destructive' : n! > 0 ? 'text-success' : 'text-muted-foreground'}`}>{g} trong 7 ngày</dd>;
}
