import type { ActivityEvent } from '../executor/events';
import { mask } from '../executor/events';

export interface LiveEvent {
  seq: number;
  at: string;
  agent: string;
  job: number;
  task: string;
  event: ActivityEvent;
}

export interface LiveLog {
  seq: number;
  at: string;
  level: 'info' | 'warn' | 'error';
  msg: string;
  agent?: string;
  task?: string;
  job?: number;
  detail?: string;
}

export type LiveItem = { type: 'event'; data: LiveEvent } | { type: 'log'; data: LiveLog };

export const LIVE_KEEP = { events: 400, logs: 300 } as const;

const SKIP_FIELDS = new Set(['agent', 'task', 'job']);

export class LiveFeed {
  private seq = 0;
  readonly events: LiveEvent[] = [];
  readonly logs: LiveLog[] = [];
  private readonly listeners = new Set<(item: LiveItem) => void>();

  event(agent: string, job: number, task: string, event: ActivityEvent) {
    const e: LiveEvent = { seq: ++this.seq, at: new Date().toISOString(), agent, job, task, event };
    this.push(this.events, e, LIVE_KEEP.events);
    this.emit({ type: 'event', data: e });
  }

  log(level: LiveLog['level'], msg: string, fields: Record<string, unknown>) {
    const detail = Object.entries(fields)
      .filter(([k, v]) => !SKIP_FIELDS.has(k) && v !== undefined && v !== null)
      .map(([k, v]) => `${k}=${typeof v === 'string' ? v : JSON.stringify(v)}`)
      .join(' ');
    const l: LiveLog = {
      seq: ++this.seq,
      at: new Date().toISOString(),
      level,
      msg: mask(msg),
      agent: typeof fields.agent === 'string' ? fields.agent : undefined,
      task: typeof fields.task === 'string' ? fields.task : undefined,
      job: typeof fields.job === 'number' ? fields.job : undefined,
      detail: detail ? mask(detail) : undefined,
    };
    this.push(this.logs, l, LIVE_KEEP.logs);
    this.emit({ type: 'log', data: l });
  }

  subscribe(fn: (item: LiveItem) => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  eventsOf(job: number): LiveEvent[] {
    return this.events.filter((e) => e.job === job);
  }

  private push<T>(list: T[], item: T, keep: number) {
    list.push(item);
    if (list.length > keep) list.splice(0, list.length - keep);
  }

  private emit(item: LiveItem) {
    for (const fn of this.listeners)
      try {
        fn(item);
      } catch {}
  }
}

export const live = new LiveFeed();
