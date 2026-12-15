import type { ActivityEvent } from '../executor/events';
import { mask } from '../executor/events';

/**
 * Luồng "đang làm gì" trong tiến trình runner cho giao diện web cục bộ (TEST-296, tab Trực tiếp): sự kiện của phiên CLI (cùng dữ liệu đã che
 * bí mật gửi văn phòng 3D — bật cả khi `activity_stream: false`) + dòng log runner. Giữ một vòng đệm gần nhất để trang mở sau vẫn thấy lịch sử.
 * Không ghi đĩa, không gửi đi đâu; người nghe lỗi không làm hỏng job.
 */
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
  /** Các trường còn lại `khoá=giá trị` (đã che bí mật). */
  detail?: string;
}

export type LiveItem = { type: 'event'; data: LiveEvent } | { type: 'log'; data: LiveLog };

/** Số sự kiện / dòng log giữ lại cho trang mới mở. */
export const LIVE_KEEP = { events: 400, logs: 300 } as const;

const SKIP_FIELDS = new Set(['agent', 'task', 'job']);

export class LiveFeed {
  private seq = 0;
  readonly events: LiveEvent[] = [];
  readonly logs: LiveLog[] = [];
  private readonly listeners = new Set<(item: LiveItem) => void>();

  /** Sự kiện của phiên CLI. */
  event(agent: string, job: number, task: string, event: ActivityEvent) {
    const e: LiveEvent = { seq: ++this.seq, at: new Date().toISOString(), agent, job, task, event };
    this.push(this.events, e, LIVE_KEEP.events);
    this.emit({ type: 'event', data: e });
  }

  /** Một dòng log runner (gọi từ `log()`; chuỗi đã qua `redact`, ở đây che thêm mẫu token hay gặp). */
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

  /** Nghe sự kiện mới; trả hàm huỷ. */
  subscribe(fn: (item: LiveItem) => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  /** Sự kiện của một job (ngăn "Sự kiện" trong chi tiết job) — chỉ còn trong vòng đệm. */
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
      } catch {
        /* người nghe lỗi không làm hỏng runner */
      }
  }
}

/** Luồng dùng chung của tiến trình. */
export const live = new LiveFeed();
