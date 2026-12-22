import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';
import { hubErrorMessage, type OfficeConnection } from '../api/officeHub';
import type { ConnState } from '../store/office.store';
import type { BotActivityDto, BotWatchDto, BotWatchEventDto } from '../types/office.types';

export const BOT_WATCH_MAX_EVENTS = 200;
export const BOT_WATCH_END_REASON: Record<string, string> = {
  range: 'Bạn đã đi ra xa', offline: 'Bot đã offline', left: 'Bạn đã rời văn phòng',
};
const REWATCH_DELAY = 600, REWATCH_RETRY = 1200;
export const BOT_WATCH_SLOW_MS = 8000;

export interface BotWatchView {
  botId: string;
  name: string;
  connecting: boolean;
  slow: boolean;
  lost: boolean;
  busy: boolean | null;
  task: string | null;
  model: string | null;
  turns: number | null;
  costUsd: number | null;
  startedAt: string | null;
  endedAt: string | null;
  events: BotWatchEventDto[];
}

const fresh = (botId: string, name: string): BotWatchView =>
  ({ botId, name, connecting: true, slow: false, lost: false, busy: null, task: null, model: null, turns: null, costUsd: null, startedAt: null, endedAt: null, events: [] });

export function mergeEvents(list: BotWatchEventDto[], incoming: BotWatchEventDto[]): BotWatchEventDto[] {
  if (!incoming.length) return list;
  const byId = new Map(list.map((e) => [e.id, e]));
  let from = 0;
  for (const e of incoming) {
    byId.set(e.id, e);
    if (e.kind === 'session_start' && e.seq > from) from = e.seq;
  }
  const out = [...byId.values()].filter((e) => e.seq >= from).sort((a, b) => a.seq - b.seq);
  return out.length > BOT_WATCH_MAX_EVENTS ? out.slice(out.length - BOT_WATCH_MAX_EVENTS) : out;
}

function apply(v: BotWatchView, events: BotWatchEventDto[], busy: boolean | null | undefined, task: string | null | undefined, cleared = false): BotWatchView {
  const next: BotWatchView = { ...v, busy: busy ?? null, task: task ?? null, events: cleared ? [] : mergeEvents(v.events, events) };
  if (cleared) Object.assign(next, { startedAt: null, endedAt: null });
  for (const e of [...events].sort((a, b) => a.seq - b.seq)) {
    if (e.kind === 'session_start') Object.assign(next, { model: null, turns: null, costUsd: null, startedAt: e.at, endedAt: null });
    if (e.kind === 'session_end') next.endedAt = e.at;
    if (e.model != null) next.model = e.model;
    if (e.turns != null) next.turns = e.turns;
    if (e.costUsd != null) next.costUsd = e.costUsd;
  }
  return next;
}

const applySnapshot = (v: BotWatchView, dto: BotWatchDto): BotWatchView =>
  ({ ...apply(v, dto.events ?? [], dto.busy, dto.task), name: dto.name || v.name, connecting: false, slow: false, lost: false });

export function useBotWatch(connRef: RefObject<OfficeConnection | null>, conn: ConnState, hint: (text: string) => void) {
  const [view, setView] = useState<BotWatchView | null>(null);
  const viewRef = useRef(view);
  viewRef.current = view;
  const hintRef = useRef(hint);
  hintRef.current = hint;

  const attempt = useRef(0);
  const watch = useCallback(async (botId: string, name: string) => {
    const c = connRef.current;
    if (!c) return;
    const my = ++attempt.current;
    setView((v) => (v?.botId === botId ? { ...v, name, connecting: true, slow: false } : fresh(botId, name)));
    try {
      const dto = await c.watchBot(botId);
      setView((v) => (v?.botId === botId ? applySnapshot(v, dto) : v));
    } catch (err) {
      if (my !== attempt.current) return;
      if (!c.connected) return;
      setView((v) => (v?.botId === botId ? null : v));
      hintRef.current(hubErrorMessage(err, 'Chưa xem được bot này'));
    }
  }, [connRef]);

  const retry = useCallback(async () => {
    const v = viewRef.current, c = connRef.current;
    if (!v || !c) return;
    const botId = v.botId, my = ++attempt.current;
    setView((x) => (x?.botId === botId ? { ...x, connecting: true, slow: false } : x));
    try {
      const dto = await c.watchBot(botId);
      setView((x) => (x?.botId === botId ? applySnapshot(x, dto) : x));
    } catch (err) {
      if (my !== attempt.current) return;
      setView((x) => (x?.botId === botId && x.connecting ? { ...x, slow: true } : x));
      hintRef.current(hubErrorMessage(err, 'Chưa kết nối được, thử lại sau ít giây'));
    }
  }, [connRef]);

  const connecting = !!view?.connecting, slow = !!view?.slow, watchedId = view?.botId;
  useEffect(() => {
    if (!connecting || slow) return;
    const t = window.setTimeout(() => setView((x) => (x && x.botId === watchedId && x.connecting ? { ...x, slow: true } : x)), BOT_WATCH_SLOW_MS);
    return () => clearTimeout(t);
  }, [connecting, slow, watchedId]);

  const close = useCallback(() => {
    if (!viewRef.current) return;
    setView(null);
    void connRef.current?.unwatchBot().catch(() => { });
  }, [connRef]);

  const pending = useRef<BotActivityDto[]>([]);
  const raf = useRef(0);
  const flush = useCallback(() => {
    raf.current = 0;
    const batches = pending.current;
    pending.current = [];
    if (!batches.length) return;
    setView((v) => batches.reduce<BotWatchView | null>(
      (x, b) => (x && x.botId === b.botId ? apply(x, b.events ?? [], b.busy, b.task, !!b.cleared) : x), v));
  }, []);
  const onActivity = useCallback((b: BotActivityDto) => {
    pending.current.push(b);
    if (document.visibilityState === 'hidden') { cancelAnimationFrame(raf.current); flush(); return; }
    if (!raf.current) raf.current = requestAnimationFrame(flush);
  }, [flush]);
  useEffect(() => () => cancelAnimationFrame(raf.current), []);

  const onEnded = useCallback((botId: string, reason: string) => {
    if (viewRef.current?.botId !== botId) return;
    setView(null);
    hintRef.current(BOT_WATCH_END_REASON[reason] ?? 'Đã dừng xem bot');
  }, []);

  const prevConn = useRef(conn);
  useEffect(() => {
    const was = prevConn.current;
    prevConn.current = conn;
    const v = viewRef.current;
    if (!v) return;
    if (conn === 'kicked') { setView(null); return; }
    if (conn === 'reconnecting') { setView((x) => (x ? { ...x, connecting: true, lost: true } : x)); return; }
    if (conn !== 'online' || was !== 'reconnecting') return;
    let alive = true, timer = 0;
    const again = (retriesLeft: number) => {
      const c = connRef.current;
      if (!alive || !c || viewRef.current?.botId !== v.botId) return;
      c.watchBot(v.botId)
        .then((dto) => { if (alive) setView((x) => (x?.botId === v.botId ? applySnapshot(x, dto) : x)); })
        .catch((err: unknown) => {
          if (!alive) return;
          if (retriesLeft > 0) { timer = window.setTimeout(() => again(retriesLeft - 1), REWATCH_RETRY); return; }
          setView((x) => (x?.botId === v.botId ? null : x));
          hintRef.current(hubErrorMessage(err, 'Chưa xem lại được bot này'));
        });
    };
    timer = window.setTimeout(() => again(1), REWATCH_DELAY);
    return () => { alive = false; clearTimeout(timer); };
  }, [conn, connRef]);

  useEffect(() => () => { void connRef.current?.unwatchBot().catch(() => { }); }, [connRef]);

  return { view, watch, retry, close, onActivity, onEnded };
}
