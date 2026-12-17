import { useState } from 'react';
import { Button } from '@/components/common/button';
import { Spinner } from '@/components/feedback/Spinner';
import { useElementWidth } from '@/hooks/useElementWidth';
import { formatDate } from '@/utils/date';
import { useYouTubeStats } from '../../hooks/useYouTube';
import type { IYouTubeChannelStat } from '../../types/youtube.types';
import { ytCompact, ytCount, ytGrowth } from '../../utils/youtube';

const H = 220;
const PAD = { top: 12, right: 12, bottom: 28, left: 52 };
const METRICS = [
  { key: 'subscriberCount', label: 'Người đăng ký' },
  { key: 'viewCount', label: 'Lượt xem' },
  { key: 'videoCount', label: 'Video' },
] as const;
const RANGES = [{ days: 30, label: '30 ngày' }, { days: 90, label: '90 ngày' }, { days: 365, label: '1 năm' }] as const;
type MetricKey = (typeof METRICS)[number]['key'];

/** Thang trục Y "đẹp" (bước 1 / 2 / 5 × 10^n) phủ [min, max] — KHÔNG ép gồm 0 (số tích luỹ lớn, gồm 0 thì đường gần như phẳng). */
function niceRange(min: number, max: number, count = 4) {
  const span = max - min || Math.max(1, Math.abs(max) * 0.1);
  const raw = span / count;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 5, 10].map((m) => m * mag).find((s) => s >= raw) ?? 10 * mag;
  const lo = Math.floor(min / step) * step;
  const hi = Math.max(Math.ceil(max / step) * step, lo + step);
  const ticks: number[] = [];
  for (let v = lo; v <= hi + step / 2; v += step) ticks.push(Math.round(v));
  return { min: lo, max: hi, ticks };
}

const short = (date: string) => formatDate(date).slice(0, 5); // "17/12"

/**
 * Biểu đồ tăng trưởng kênh YouTube (TEST-301) ở trang chi tiết kênh: một số liệu mỗi lần (đăng ký / lượt xem / video — một trục Y), 30 / 90 ngày /
 * 1 năm. Đường SVG thuần, màu `stroke-primary`; trỏ chuột / chạm / phím ← → đổi ngày đang xem ở dòng số liệu phía trên (mặc định ngày mới nhất).
 * Bảng số liệu ẩn cho trình đọc màn hình. Số liệu ghi mỗi lần đồng bộ thành công (một dòng / ngày), ngày thiếu thì nối điểm liền kề.
 */
export function YouTubeGrowthChart({ channelId }: { channelId: string }) {
  const [metric, setMetric] = useState<MetricKey>('subscriberCount');
  const [days, setDays] = useState<number>(90);
  const { data, isLoading } = useYouTubeStats(channelId, days);
  const label = METRICS.find((m) => m.key === metric)!.label;
  const points = (data ?? []).filter((s): s is IYouTubeChannelStat & Record<MetricKey, number> => s[metric] != null);

  return (
    <section className="grid gap-3 rounded-xl border bg-card p-4" data-testid="youtube-growth">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-base font-semibold">Tăng trưởng</h2>
        <div className="flex flex-wrap gap-2">
          <div className="flex gap-1" role="group" aria-label="Số liệu">
            {METRICS.map((m) => (
              <Button key={m.key} size="sm" variant={metric === m.key ? 'secondary' : 'ghost'} aria-pressed={metric === m.key} onClick={() => setMetric(m.key)}>
                {m.label}
              </Button>
            ))}
          </div>
          <div className="flex gap-1" role="group" aria-label="Khoảng thời gian">
            {RANGES.map((r) => (
              <Button key={r.days} size="sm" variant={days === r.days ? 'secondary' : 'ghost'} aria-pressed={days === r.days} onClick={() => setDays(r.days)}>
                {r.label}
              </Button>
            ))}
          </div>
        </div>
      </div>
      {isLoading ? <Spinner /> : points.length < 2 ? (
        <p className="py-8 text-center text-sm text-muted-foreground" data-testid="youtube-growth-empty">
          {metric === 'subscriberCount' && (data ?? []).length > 0 && points.length === 0
            ? 'Kênh ẩn số người đăng ký.'
            : 'Chưa đủ số liệu để vẽ — mỗi ngày đồng bộ thành công ghi một điểm, cần ít nhất 2 ngày.'}
        </p>
      ) : <Plot points={points} metric={metric} label={label} />}
    </section>
  );
}

function Plot({ points, metric, label }: { points: (IYouTubeChannelStat & Record<MetricKey, number>)[]; metric: MetricKey; label: string }) {
  const [ref, width] = useElementWidth<HTMLDivElement>();
  const [active, setActive] = useState<number | null>(null);
  const n = points.length;
  const values = points.map((p) => p[metric]);
  const scale = niceRange(Math.min(...values), Math.max(...values));
  const w = Math.max(width, 240);
  const innerW = w - PAD.left - PAD.right;
  const innerH = H - PAD.top - PAD.bottom;
  const x = (i: number) => PAD.left + (innerW * i) / (n - 1);
  const y = (v: number) => PAD.top + ((scale.max - v) / (scale.max - scale.min || 1)) * innerH;
  const path = values.map((v, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(' ');
  const idx = active ?? n - 1;
  const sel = points[idx];
  const change = ytGrowth(sel[metric] - values[0]);
  const labelEvery = Math.max(1, Math.ceil(n / Math.max(2, Math.floor(innerW / 64))));
  const pick = (clientX: number, el: Element) => {
    const r = el.getBoundingClientRect();
    setActive(Math.min(n - 1, Math.max(0, Math.round(((clientX - r.left - PAD.left) / innerW) * (n - 1)))));
  };

  return (
    <div className="grid gap-2">
      <p className="flex flex-wrap items-baseline gap-x-3 text-sm" aria-live="polite" data-testid="youtube-growth-readout">
        <span className="text-muted-foreground">{formatDate(sel.date)}</span>
        <span><span className="text-muted-foreground">{label}: </span><b className="tabular-nums">{ytCount(sel[metric])}</b></span>
        {idx > 0 && change && (
          <span className="text-muted-foreground">{change} so với {formatDate(points[0].date)}</span>
        )}
      </p>
      <div ref={ref} className="w-full min-w-0 overflow-hidden">
        <svg width={w} height={H} role="img" aria-label={`Biểu đồ ${label.toLowerCase()} ${n} ngày`} tabIndex={0}
          className="block touch-none rounded-md outline-offset-2 select-none"
          onPointerMove={(e) => pick(e.clientX, e.currentTarget)} onPointerDown={(e) => pick(e.clientX, e.currentTarget)}
          onPointerLeave={(e) => e.pointerType === 'mouse' && setActive(null)}
          onKeyDown={(e) => {
            if (e.key === 'ArrowLeft') { e.preventDefault(); setActive(Math.max(0, idx - 1)); }
            if (e.key === 'ArrowRight') { e.preventDefault(); setActive(Math.min(n - 1, idx + 1)); }
          }}>
          {scale.ticks.map((t) => (
            <g key={t}>
              <line x1={PAD.left} x2={w - PAD.right} y1={y(t)} y2={y(t)} className="stroke-border" strokeDasharray="3 3" />
              <text x={PAD.left - 6} y={y(t)} dy="0.32em" textAnchor="end" className="fill-muted-foreground text-[10px] tabular-nums">{ytCompact(t)}</text>
            </g>
          ))}
          {points.map((p, i) => (i % labelEvery === (n - 1) % labelEvery) && (
            <text key={p.date} x={x(i)} y={H - PAD.bottom + 16} textAnchor="middle"
              className={`text-[10px] ${i === idx ? 'fill-foreground font-medium' : 'fill-muted-foreground'}`}>{short(p.date)}</text>
          ))}
          <line x1={x(idx)} x2={x(idx)} y1={PAD.top} y2={H - PAD.bottom} className="pointer-events-none stroke-muted-foreground/50" />
          <path d={path} fill="none" className="pointer-events-none stroke-primary" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
          <circle cx={x(idx)} cy={y(sel[metric])} r={4.5} className="pointer-events-none fill-primary stroke-card" strokeWidth={2} />
        </svg>
      </div>
      <table className="sr-only">
        <caption>{label} theo ngày</caption>
        <thead><tr><th scope="col">Ngày</th><th scope="col">{label}</th></tr></thead>
        <tbody>{points.map((p) => <tr key={p.date}><th scope="row">{formatDate(p.date)}</th><td>{ytCount(p[metric])}</td></tr>)}</tbody>
      </table>
    </div>
  );
}
