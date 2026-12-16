import { useState } from 'react';
import { Search, SquarePlay } from 'lucide-react';
import { Input } from '@/components/common/input';
import { SelectField } from '@/components/common/SelectField';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/common/table';
import { TablePagination, usePageState } from '@/components/common/pagination';
import { Spinner } from '@/components/feedback/Spinner';
import { useDebounce } from '@/hooks/useDebounce';
import { formatDate } from '@/utils/date';
import { useYouTubeVideos } from '../../hooks/useYouTube';
import type { YouTubeVideoSort } from '../../types/youtube.types';
import { ytCount, ytDuration } from '../../utils/youtube';

const SORTS = [{ value: 'newest', label: 'Mới nhất' }, { value: 'views', label: 'Xem nhiều nhất' }];

/** Ảnh video + thời lượng ở góc (ảnh thiếu / lỗi → khối `bg-muted` có icon). */
function Thumb({ url, duration }: { url: string | null; duration: number | null }) {
  const [broken, setBroken] = useState(false);
  return (
    <span className="relative grid aspect-video w-24 shrink-0 place-items-center overflow-hidden rounded-md bg-muted text-muted-foreground sm:w-28">
      {url && !broken ? <img src={url} alt="" loading="lazy" referrerPolicy="no-referrer" className="size-full object-cover" onError={() => setBroken(true)} />
        : <SquarePlay className="size-5" />}
      {duration != null && (
        <span className="absolute right-1 bottom-1 rounded-sm bg-background/85 px-1 text-[11px]/4 font-medium text-foreground tabular-nums">{ytDuration(duration)}</span>
      )}
    </span>
  );
}

/** Video của kênh (TEST-297): tìm theo tiêu đề, sắp xếp mới nhất / xem nhiều nhất, phân trang ở back-end. Bấm dòng → `onOpen(videoId)`. */
export function YouTubeVideoList({ channelId, onOpen }: { channelId: string; onOpen: (videoId: string) => void }) {
  const [search, setSearch] = useState('');
  const [sort, setSort] = useState<YouTubeVideoSort>('newest');
  const q = useDebounce(search, 300);
  const pg = usePageState('youtube-videos', `${q}|${sort}`);
  const { data, isLoading } = useYouTubeVideos(channelId, { ...pg.query, search: q, sort });
  const items = data?.items ?? [];
  return (
    <div className="grid gap-3" data-testid="youtube-videos">
      <div className="flex flex-wrap items-end gap-2">
        <div className="relative min-w-52 flex-1 sm:max-w-sm">
          <Search className="absolute top-2.5 left-2.5 size-4 text-muted-foreground" />
          <Input className="pl-8" placeholder="Tìm theo tiêu đề" value={search} onChange={(e) => setSearch(e.target.value)} aria-label="Tìm video" />
        </div>
        <div className="w-44"><SelectField id="yt-sort" label="" value={sort} onChange={(v) => setSort((v as YouTubeVideoSort | null) ?? 'newest')} options={SORTS} /></div>
      </div>
      <div className="rounded-xl border bg-card">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Video</TableHead><TableHead className="hidden md:table-cell">Ngày đăng</TableHead>
              <TableHead className="hidden text-right md:table-cell">Lượt xem</TableHead><TableHead className="hidden text-right lg:table-cell">Thích</TableHead>
              <TableHead className="hidden text-right lg:table-cell">Bình luận</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {isLoading && <TableRow><TableCell colSpan={5}><Spinner /></TableCell></TableRow>}
            {!isLoading && items.length === 0 && (
              <TableRow><TableCell colSpan={5} className="py-8 text-center text-muted-foreground whitespace-normal">
                {q.trim() ? `Không có video nào khớp “${q.trim()}”.` : 'Chưa có video nào. Bấm Đồng bộ để lấy video từ YouTube.'}
              </TableCell></TableRow>
            )}
            {items.map((v) => (
              <TableRow key={v.videoId} className="cursor-pointer" tabIndex={0} onClick={() => onOpen(v.videoId)}
                onKeyDown={(e) => e.key === 'Enter' && onOpen(v.videoId)} data-testid="youtube-video-row">
                <TableCell className="whitespace-normal">
                  <div className="flex items-center gap-3">
                    <Thumb url={v.thumbnailUrl} duration={v.durationSeconds} />
                    <div className="min-w-0">
                      <div className="line-clamp-2 font-medium">{v.title}</div>
                      <div className="text-xs text-muted-foreground tabular-nums md:hidden">{ytCount(v.viewCount)} lượt xem · {formatDate(v.publishedAt)}</div>
                    </div>
                  </div>
                </TableCell>
                <TableCell className="hidden tabular-nums md:table-cell">{formatDate(v.publishedAt)}</TableCell>
                <TableCell className="hidden text-right tabular-nums md:table-cell">{ytCount(v.viewCount)}</TableCell>
                <TableCell className="hidden text-right tabular-nums lg:table-cell">{ytCount(v.likeCount)}</TableCell>
                <TableCell className="hidden text-right tabular-nums lg:table-cell">{ytCount(v.commentCount)}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
      <TablePagination state={pg} total={data?.total} unit="video" />
    </div>
  );
}
