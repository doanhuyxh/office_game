import { formatNumber } from '@/utils/number';

/** Số đếm YouTube: null (chưa đồng bộ / bị ẩn) → "—". */
export const ytCount = (n: number | null | undefined) => (n == null ? '—' : formatNumber(n, 0));

const compactFmt = new Intl.NumberFormat('vi-VN', { notation: 'compact', maximumFractionDigits: 1 });
/** Số đếm YouTube viết gọn (TEST-300): 6.310 → "6,3 N", 2.636.053 → "2,6 Tr"; null → "—". Số đầy đủ dùng {@link ytCount} (tooltip). */
export const ytCompact = (n: number | null | undefined) => (n == null ? '—' : compactFmt.format(n));

/** Mức tăng (TEST-301): 120 → "+120", −3 → "−3", 2.636.053 → "+2,6 Tr" khi `compact`; null → null (không hiện). */
export function ytGrowth(n: number | null | undefined, compact = false): string | null {
  if (n == null) return null;
  const abs = compact ? ytCompact(Math.abs(n)) : formatNumber(Math.abs(n), 0);
  return n > 0 ? `+${abs}` : n < 0 ? `−${abs}` : '0';
}

/** Thời lượng video (giây) → "1:35" / "1:02:03"; null → "". */
export function ytDuration(s: number | null | undefined) {
  if (s == null) return '';
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), sec = s % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  return h > 0 ? `${h}:${pad(m)}:${pad(sec)}` : `${m}:${pad(sec)}`;
}

/** Link xem video trên YouTube / trình phát nhúng (youtube-nocookie — CSP frame-src đã cho phép). */
export const ytWatchUrl = (videoId: string) => `https://www.youtube.com/watch?v=${encodeURIComponent(videoId)}`;
export const ytEmbedUrl = (videoId: string) => `https://www.youtube-nocookie.com/embed/${encodeURIComponent(videoId)}`;
