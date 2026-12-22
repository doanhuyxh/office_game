import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';

interface Options {
  count: number;
  keyOf: (index: number) => number;
  estimate: (index: number) => number;
  overscan?: number;
}

function indexAt(offsets: Float64Array, count: number, y: number) {
  let lo = 0, hi = count;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (offsets[mid + 1] <= y) lo = mid + 1;
    else hi = mid;
  }
  return Math.min(lo, Math.max(0, count - 1));
}

export function useVirtualList({ count, keyOf, estimate, overscan = 800 }: Options) {
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const sizes = useRef(new Map<number, number>());
  const [version, setVersion] = useState(0);
  const [view, setView] = useState({ top: 0, height: 600 });

  const offsets = useMemo(() => {
    const o = new Float64Array(count + 1);
    for (let i = 0; i < count; i++) o[i + 1] = o[i] + (sizes.current.get(keyOf(i)) ?? estimate(i));
    return o;
  }, [count, keyOf, estimate, version]);
  const offsetsRef = useRef(offsets);
  offsetsRef.current = offsets;

  const observer = useMemo(() => typeof ResizeObserver === 'undefined' ? null : new ResizeObserver((entries) => {
    let changed = false, shift = 0;
    const el = scrollRef.current;
    for (const e of entries) {
      const node = e.target as HTMLElement;
      const index = Number(node.dataset.index);
      const key = Number(node.dataset.key);
      const h = e.borderBoxSize?.[0]?.blockSize ?? node.getBoundingClientRect().height;
      const prev = sizes.current.get(key);
      if (prev !== undefined && Math.abs(prev - h) < 0.5) continue;
      const old = prev ?? (offsetsRef.current[index + 1] - offsetsRef.current[index]);
      sizes.current.set(key, h);
      changed = true;
      if (el && offsetsRef.current[index + 1] <= el.scrollTop + 1) shift += h - old;
    }
    if (!changed) return;
    if (el && shift) el.scrollTop += shift;
    setVersion((v) => v + 1);
  }), []);
  useEffect(() => () => observer?.disconnect(), [observer]);

  const measureRef = useCallback((node: HTMLElement | null) => {
    if (!node || !observer) return;
    observer.observe(node);
    return () => observer.unobserve(node);
  }, [observer]);

  const sync = useCallback(() => {
    const el = scrollRef.current;
    if (el) setView((v) => (v.top === el.scrollTop && v.height === el.clientHeight ? v : { top: el.scrollTop, height: el.clientHeight }));
  }, []);
  const frame = useRef(0);
  const onScroll = useCallback(() => {
    cancelAnimationFrame(frame.current);
    frame.current = requestAnimationFrame(sync);
  }, [sync]);
  useLayoutEffect(() => {
    sync();
    const el = scrollRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(sync);
    ro.observe(el);
    return () => ro.disconnect();
  }, [sync]);

  const total = offsets[count] ?? 0;
  const items = useMemo(() => {
    if (!count) return [];
    const start = indexAt(offsets, count, Math.max(0, view.top - overscan));
    const end = indexAt(offsets, count, view.top + view.height + overscan);
    const out: number[] = [];
    for (let i = start; i <= end; i++) out.push(i);
    return out;
  }, [offsets, count, view, overscan]);

  const scrollTo = useCallback((index: number) => {
    const el = scrollRef.current;
    if (!el) return;
    const go = () => {
      const o = offsetsRef.current;
      el.scrollTop = index < 0 ? el.scrollHeight : o[Math.min(index, o.length - 1)];
    };
    go();
    requestAnimationFrame(() => requestAnimationFrame(go));
  }, []);

  return { scrollRef, measureRef, onScroll, items, offsets, total, scrollTo, firstVisible: count ? indexAt(offsets, count, view.top) : 0 };
}
