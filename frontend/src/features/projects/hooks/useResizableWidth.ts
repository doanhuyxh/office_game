import { useEffect, useRef, useState } from 'react';

const remPx = () => parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(v, hi));

function load(key: string): number | null {
  try {
    const n = Number(localStorage.getItem(key));
    return Number.isFinite(n) && n > 0 ? n : null;
  } catch { return null; }
}
function save(key: string, w: number | null) {
  try { if (w == null) localStorage.removeItem(key); else localStorage.setItem(key, String(Math.round(w))); } catch { }
}

type Options = {
  storageKey: string;
  minRem: number;
  maxRem: number;
  maxFraction: number;
  stepPx?: number;
};

export function useResizableWidth({ storageKey, minRem, maxRem, maxFraction, stepPx = 16 }: Options) {
  const [width, setWidth] = useState<number | null>(() => load(storageKey));
  const [target, targetRef] = useState<HTMLElement | null>(null);
  const [container, containerRef] = useState<HTMLElement | null>(null);
  const [actual, setActual] = useState(0);
  const [containerW, setContainerW] = useState(0);
  const [dragging, setDragging] = useState(false);
  const gesture = useRef<{ x: number; w: number } | null>(null);
  const widthRef = useRef(width);
  widthRef.current = width;

  useEffect(() => {
    if (!target && !container) return;
    const ro = new ResizeObserver(() => {
      if (target) setActual(target.getBoundingClientRect().width);
      if (container) setContainerW(container.clientWidth);
    });
    if (target) ro.observe(target);
    if (container) ro.observe(container);
    return () => ro.disconnect();
  }, [target, container]);

  const rem = remPx();
  const min = minRem * rem;
  const max = Math.max(min, containerW > 0 ? Math.min(maxRem * rem, containerW * maxFraction) : maxRem * rem);
  const value = width == null ? null : clamp(width, min, max);
  const current = value ?? (actual || min);

  const setBody = (on: boolean) => {
    document.body.style.userSelect = on ? 'none' : '';
    document.body.style.cursor = on ? 'col-resize' : '';
  };
  useEffect(() => () => { if (gesture.current) setBody(false); }, []);

  const commit = (w: number | null) => { setWidth(w); save(storageKey, w); };

  const onPointerDown = (e: React.PointerEvent<HTMLElement>) => {
    if (e.button !== 0) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    gesture.current = { x: e.clientX, w: target?.getBoundingClientRect().width ?? current };
    setDragging(true);
    setBody(true);
  };
  const onPointerMove = (e: React.PointerEvent<HTMLElement>) => {
    const g = gesture.current;
    if (!g || !e.currentTarget.hasPointerCapture(e.pointerId)) return;
    setWidth(clamp(g.w + e.clientX - g.x, min, max));
  };
  const end = () => {
    if (!gesture.current) return;
    gesture.current = null;
    setDragging(false);
    setBody(false);
    save(storageKey, widthRef.current);
  };
  const onKeyDown = (e: React.KeyboardEvent<HTMLElement>) => {
    const step = e.shiftKey ? stepPx * 4 : stepPx;
    const next = e.key === 'ArrowLeft' ? current - step : e.key === 'ArrowRight' ? current + step
      : e.key === 'Home' ? min : e.key === 'End' ? max : null;
    if (next == null) return;
    e.preventDefault();
    commit(clamp(next, min, max));
  };

  return {
    width: value,
    dragging,
    targetRef,
    containerRef,
    reset: () => commit(null),
    handleProps: {
      role: 'separator' as const,
      tabIndex: 0,
      'aria-orientation': 'vertical' as const,
      'aria-valuenow': Math.round(current),
      'aria-valuemin': Math.round(min),
      'aria-valuemax': Math.round(max),
      onPointerDown, onPointerMove, onPointerUp: end, onPointerCancel: end, onLostPointerCapture: end,
      onKeyDown,
      onDoubleClick: () => commit(null),
    },
  };
}
