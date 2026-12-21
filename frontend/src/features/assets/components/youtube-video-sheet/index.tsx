import { Copy, ExternalLink } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/common/button';
import { Sheet, SheetBody, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/common/sheet';
import { Spinner } from '@/components/feedback/Spinner';
import { formatDate, formatDateTime } from '@/utils/date';
import { errorMessage } from '@/utils/errors';
import { useYouTubeVideo } from '../../hooks/useYouTube';
import { ytCount, ytDuration, ytEmbedUrl } from '../../utils/youtube';

/**
 * Chi tiết video (TEST-297) — sheet mở từ danh sách, nhớ trên URL `?video=`. Trình phát youtube-nocookie, số liệu, mô tả chữ thuần (không render
 * HTML / Markdown), thẻ, link YouTube + sao chép link.
 */
export function YouTubeVideoSheet({ channelId, videoId, onClose }: { channelId: string; videoId: string | null; onClose: () => void }) {
  const { data, isLoading, error } = useYouTubeVideo(channelId, videoId);
  const v = data?.video;
  return (
    <Sheet open={!!videoId} onOpenChange={(o) => !o && onClose()}>
      <SheetContent className="w-full sm:max-w-xl" data-testid="youtube-video-sheet">
        {isLoading ? <div className="p-6"><Spinner /></div> : !data || !v ? (
          <>
            <SheetHeader><SheetTitle>Chi tiết video</SheetTitle><SheetDescription>{errorMessage(error, 'Không tìm thấy video.')}</SheetDescription></SheetHeader>
          </>
        ) : (
          <>
            <SheetHeader>
              <SheetTitle className="pr-6 leading-snug">{v.title}</SheetTitle>
              <SheetDescription>{[data.channelTitle, `đăng ${formatDate(v.publishedAt)}`].filter(Boolean).join(' · ')}</SheetDescription>
            </SheetHeader>
            <SheetBody className="grid gap-5 px-4 pb-6">
              <div className="aspect-video overflow-hidden rounded-lg bg-muted">
                <iframe src={ytEmbedUrl(v.videoId)} title={v.title} className="size-full" referrerPolicy="strict-origin-when-cross-origin"
                  allow="accelerometer; encrypted-media; gyroscope; picture-in-picture; fullscreen" allowFullScreen />
              </div>
              <dl className="grid grid-cols-3 rounded-lg border [&>div]:grid [&>div]:gap-0.5 [&>div]:p-3">
                <div className="border-r"><dt className="text-sm text-muted-foreground">Lượt xem</dt><dd className="font-semibold tabular-nums">{ytCount(v.viewCount)}</dd></div>
                <div className="border-r"><dt className="text-sm text-muted-foreground">Thích</dt>
                  <dd className="font-semibold tabular-nums">{v.likeCount == null ? 'Ẩn' : ytCount(v.likeCount)}</dd></div>
                <div><dt className="text-sm text-muted-foreground">Bình luận</dt>
                  <dd className="font-semibold tabular-nums">{v.commentCount == null ? 'Đã tắt' : ytCount(v.commentCount)}</dd></div>
              </dl>
              <div className="flex flex-wrap gap-2">
                <Button asChild size="sm" variant="outline">
                  <a href={data.url} target="_blank" rel="noopener noreferrer"><ExternalLink /> Mở trên YouTube</a>
                </Button>
                <Button size="sm" variant="outline" onClick={() => navigator.clipboard.writeText(data.url)
                  .then(() => toast.success('Đã sao chép link video'), () => toast.error('Không sao chép được, hãy chép tay'))}>
                  <Copy /> Sao chép link
                </Button>
              </div>
              <section className="grid gap-2">
                <h3 className="text-sm font-semibold">Mô tả</h3>
                {data.description
                  ? <p className="text-sm whitespace-pre-line wrap-break-word" data-testid="youtube-video-description">{data.description}</p>
                  : <p className="text-sm text-muted-foreground">Không có mô tả.</p>}
              </section>
              {data.tags.length > 0 && (
                <section className="grid gap-2">
                  <h3 className="text-sm font-semibold">Thẻ</h3>
                  <div className="flex flex-wrap gap-1.5">
                    {data.tags.map((t) => <span key={t} className="rounded-full bg-muted px-2 py-0.5 text-xs text-muted-foreground">{t}</span>)}
                  </div>
                </section>
              )}
              <section className="grid gap-2">
                <h3 className="text-sm font-semibold">Thông tin</h3>
                <dl className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-1 text-sm">
                  <dt className="text-muted-foreground">Thời lượng</dt><dd className="text-right tabular-nums">{ytDuration(v.durationSeconds) || '—'}</dd>
                  <dt className="text-muted-foreground">Ngày đăng</dt><dd className="text-right tabular-nums">{formatDate(v.publishedAt)}</dd>
                  <dt className="text-muted-foreground">Số liệu cập nhật lúc</dt><dd className="text-right tabular-nums">{formatDateTime(data.syncedAt)}</dd>
                </dl>
              </section>
            </SheetBody>
          </>
        )}
      </SheetContent>
    </Sheet>
  );
}
