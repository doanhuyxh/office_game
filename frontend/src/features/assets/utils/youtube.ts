import { formatNumber } from '@/utils/number';

export const ytCount = (n: number | null | undefined) => (n == null ? '—' : formatNumber(n, 0));

const compactFmt = new Intl.NumberFormat('vi-VN', { notation: 'compact', maximumFractionDigits: 1 });
export const ytCompact = (n: number | null | undefined) => (n == null ? '—' : compactFmt.format(n));

export function ytGrowth(n: number | null | undefined, compact = false): string | null {
  if (n == null) return null;
  const abs = compact ? ytCompact(Math.abs(n)) : formatNumber(Math.abs(n), 0);
  return n > 0 ? `+${abs}` : n < 0 ? `−${abs}` : '0';
}

export function ytDuration(s: number | null | undefined) {
  if (s == null) return '';
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), sec = s % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  return h > 0 ? `${h}:${pad(m)}:${pad(sec)}` : `${m}:${pad(sec)}`;
}

export const ytWatchUrl = (videoId: string) => `https://www.youtube.com/watch?v=${encodeURIComponent(videoId)}`;
export const ytEmbedUrl = (videoId: string) => `https://www.youtube-nocookie.com/embed/${encodeURIComponent(videoId)}`;
