import { useState } from 'react';
import { cn } from '@/utils/cn';

/** Ảnh kênh YouTube (link CDN Google); chưa có / lỗi tải → chữ cái đầu trên nền `bg-muted`. */
export function YouTubeChannelAvatar({ url, name, className }: { url: string | null | undefined; name: string; className?: string }) {
  const [broken, setBroken] = useState(false);
  if (url && !broken) {
    return <img src={url} alt="" referrerPolicy="no-referrer" className={cn('size-9 shrink-0 rounded-full object-cover', className)} onError={() => setBroken(true)} />;
  }
  return (
    <span aria-hidden className={cn('grid size-9 shrink-0 place-items-center rounded-full bg-muted font-semibold text-muted-foreground', className)}>
      {name.trim().charAt(0).toUpperCase() || '?'}
    </span>
  );
}
