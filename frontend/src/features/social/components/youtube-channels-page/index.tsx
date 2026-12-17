import { useState } from 'react';
import { Link } from '@tanstack/react-router';
import { ExternalLink, Plus, SquarePlay } from 'lucide-react';
import { Button } from '@/components/common/button';
import { StatusBadge } from '@/components/common/StatusBadge';
import { PageHeader, PageToolbar } from '@/components/layout/PageHeader';
import { Spinner } from '@/components/feedback/Spinner';
import { PATHS } from '@/config/paths';
import { socialPlatform } from '@/config/social-platforms';
import {
  type IYouTubeChannel, type IYouTubeVideo, SOCIAL_STATUS, useYouTubeChannels, useYouTubeVideos, YouTubeChannelAvatar, YouTubeNoKeyAlert, ytCompact, ytCount, ytDuration, ytGrowth,
} from '@/features/assets';
import { useMe } from '@/features/auth';
import { formatDate, formatDateTime, formatTime, todayVn, toVnDate } from '@/utils/date';

const YOUTUBE = socialPlatform('youtube');
const LATEST = { page: 1, pageSize: 4, search: '', sort: 'newest' as const };

/** "14:20 hôm nay" / "16/12/2026 09:05". */
const syncedLabel = (at: string) => (toVnDate(at) === todayVn() ? `${formatTime(at)} hôm nay` : formatDateTime(at));

/** Ảnh video 16:9 + thời lượng; thiếu / lỗi ảnh → khối `bg-muted` có icon. */
function VideoThumb({ v }: { v: IYouTubeVideo }) {
  const [broken, setBroken] = useState(false);
  return (
    <span className="relative grid aspect-video place-items-center overflow-hidden rounded-lg bg-muted text-muted-foreground">
      {v.thumbnailUrl && !broken
        ? <img src={v.thumbnailUrl} alt="" loading="lazy" referrerPolicy="no-referrer" className="size-full object-cover" onError={() => setBroken(true)} />
        : <SquarePlay className="size-6" />}
      {v.durationSeconds != null && (
        <span className="absolute right-1.5 bottom-1.5 rounded-sm bg-background/85 px-1 text-[11px]/4 font-medium text-foreground tabular-nums">
          {ytDuration(v.durationSeconds)}
        </span>
      )}
    </span>
  );
}

/** Một ô số liệu: số viết gọn (rê chuột ra số đầy đủ) + mức tăng 7 ngày (TEST-301; chưa đủ lịch sử → không hiện). */
function Stat({ label, value, growth }: { label: string; value: number | null; growth: number | null }) {
  const g = ytGrowth(growth, true);
  return (
    <div className="grid content-start gap-0.5 rounded-lg bg-muted/50 px-4 py-3">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="text-2xl font-semibold tabular-nums" title={value == null ? undefined : ytCount(value)}>{ytCompact(value)}</dd>
      {g && (
        <dd className={`text-xs tabular-nums ${growth! < 0 ? 'text-destructive' : growth! > 0 ? 'text-success' : 'text-muted-foreground'}`}
          title={`${ytGrowth(growth)} trong 7 ngày`}>{g} trong 7 ngày</dd>
      )}
    </div>
  );
}

/** Ảnh bìa kênh (TEST-301) — dải ngang cắt giữa ảnh; không có / lỗi tải → không hiện gì. */
function Banner({ url }: { url: string | null }) {
  const [broken, setBroken] = useState(false);
  if (!url || broken) return null;
  return <img src={url} alt="" referrerPolicy="no-referrer" loading="lazy" className="h-24 w-full object-cover sm:h-32" onError={() => setBroken(true)} />;
}

/** 4 video mới nhất của kênh — bấm mở sheet video ở trang chi tiết kênh (`?video=`). */
function LatestVideos({ channel }: { channel: IYouTubeChannel }) {
  const { data, isLoading } = useYouTubeVideos(channel.id, LATEST);
  const items = data?.items ?? [];
  if (isLoading) return <Spinner />;
  if (items.length === 0) return <p className="text-sm text-muted-foreground">Chưa có video nào được đồng bộ.</p>;
  return (
    <ul className="grid grid-cols-2 gap-3 lg:grid-cols-4" data-testid="youtube-card-videos">
      {items.map((v) => (
        <li key={v.videoId}>
          <Link to={PATHS.assetsYoutubeChannel} params={{ channelId: channel.id }} search={{ video: v.videoId } as never}
            className="grid gap-1.5 rounded-lg outline-offset-2 hover:opacity-90">
            <VideoThumb v={v} />
            <span className="line-clamp-2 text-sm">{v.title}</span>
            <span className="text-xs text-muted-foreground">
              {v.viewCount == null ? '' : `${ytCompact(v.viewCount)} lượt xem · `}{formatDate(v.publishedAt)}
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

/** Thẻ một kênh: ảnh bìa (TEST-301) · đầu thẻ (ảnh, tên, handle, trạng thái, giờ cập nhật) · 3 chỉ số viết gọn · video mới nhất · người giữ. */
function ChannelCard({ c, noKey }: { c: IYouTubeChannel; noKey: boolean }) {
  const broken = !noKey && c.status === 'Active' && !!c.syncError;
  const detail = { to: PATHS.assetsYoutubeChannel, params: { channelId: c.id } } as const;
  return (
    <article className="overflow-hidden rounded-xl border bg-card" data-testid="youtube-card">
      {!noKey && <Banner url={c.bannerUrl} />}
      <div className="grid gap-5 p-5">
        <header className="flex flex-wrap items-center gap-4">
          <YouTubeChannelAvatar url={c.thumbnailUrl} name={c.title ?? c.name} className="size-14 text-lg" />
          <div className="grid min-w-0 flex-1 basis-56 gap-0.5">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="truncate text-lg font-semibold"><Link {...detail} className="hover:underline">{c.name}</Link></h2>
              {broken
                ? <StatusBadge tone="danger">Đồng bộ lỗi</StatusBadge>
                : <StatusBadge tone={SOCIAL_STATUS[c.status].tone}>{SOCIAL_STATUS[c.status].label}</StatusBadge>}
            </div>
            <p className="flex flex-wrap items-center gap-x-2 text-sm text-muted-foreground">
              <span className="truncate">{noKey || !c.handle ? `ID ${c.channelId}` : c.handle}</span>
              <a href={`https://www.youtube.com/channel/${encodeURIComponent(c.channelId)}`} target="_blank" rel="noreferrer"
                className="inline-flex items-center gap-1 text-primary hover:underline">Mở trên YouTube <ExternalLink className="size-3.5" /></a>
            </p>
          </div>
          {c.syncedAt && (
            <p className={broken ? 'text-sm text-destructive' : 'text-sm text-muted-foreground'} title={c.syncError ?? undefined}>
              {broken ? 'Lỗi · số liệu lúc ' : 'Cập nhật '}{syncedLabel(c.syncedAt)}
            </p>
          )}
        </header>

        {!noKey && (
          <dl className="grid grid-cols-3 gap-3">
            <Stat label="Người đăng ký" value={c.subscriberCount} growth={c.subscriberGrowth7d} />
            <Stat label="Lượt xem" value={c.viewCount} growth={c.viewGrowth7d} />
            <Stat label="Video" value={c.videoCount} growth={c.videoGrowth7d} />
          </dl>
        )}

        {!noKey && (
          <section className="grid gap-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-semibold">Video mới nhất</h3>
              <Link {...detail} className="text-sm text-primary hover:underline">Xem tất cả{c.videoCount ? ` ${ytCount(c.videoCount)}` : ''} video →</Link>
            </div>
            <LatestVideos channel={c} />
          </section>
        )}

        <footer className="flex flex-wrap items-center justify-between gap-2 border-t pt-4 text-sm">
          <p>
            <span className="text-muted-foreground">Người giữ: </span>
            {c.holderName ? <>{c.holderName}{c.ownerDepartmentName && <span className="text-muted-foreground"> · {c.ownerDepartmentName}</span>}</>
              : <span className="text-muted-foreground">Chưa bàn giao</span>}
          </p>
          <Link {...detail} className="text-primary hover:underline">Chi tiết kênh →</Link>
        </footer>
      </div>
    </article>
  );
}

/**
 * Trang YouTube (`/social/youtube`, TEST-300) — mỗi kênh một thẻ. HR: mọi kênh; nhân viên: kênh mình đang giữ (back-end lọc).
 * Chỉ xem: thêm / sửa / bàn giao kênh ở Tài sản → MXH → YouTube; đồng bộ, toàn bộ video ở trang chi tiết kênh.
 */
export function YouTubeChannelsPage() {
  const isHr = !!useMe().data?.roles.some((r) => r === 'admin' || r === 'hr');
  const { data, isLoading } = useYouTubeChannels();
  const noKey = data ? !data.apiKeyConfigured : false;
  const rows = data?.items ?? [];
  return (
    <div className="grid grid-cols-1 gap-4">
      <PageHeader title="YouTube — kênh của công ty" />
      {isHr && (
        <PageToolbar actions={(
          <Button size="sm" asChild>
            <Link to={PATHS.assets} search={{ tab: 'social', platform: YOUTUBE.key }}><Plus /> Quản lý kênh</Link>
          </Button>
        )} />
      )}
      {noKey && <YouTubeNoKeyAlert />}
      {isLoading ? <Spinner /> : rows.length === 0 ? (
        <div className="grid justify-items-center gap-2 rounded-xl border bg-card p-6 text-center text-sm text-muted-foreground" data-testid="youtube-empty">
          <SquarePlay className="size-8" />
          {isHr
            ? <p>Chưa có kênh YouTube nào. Thêm kênh ở <Link to={PATHS.assets} search={{ tab: 'social', platform: YOUTUBE.key }} className="text-primary hover:underline">Tài sản → MXH → YouTube</Link>.</p>
            : <p>Bạn chưa được bàn giao kênh YouTube nào. Liên hệ HR để được giao.</p>}
        </div>
      ) : (
        <div className="grid gap-4" data-testid="youtube-cards">
          {rows.map((c) => <ChannelCard key={c.id} c={c} noKey={noKey} />)}
        </div>
      )}
    </div>
  );
}
