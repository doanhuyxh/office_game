import type { ActivityEvent } from '../executor/events';
import { errText, log } from '../log';
import { FailureLog, failureKey, HubEndpoint, hubUrl, isTransient } from './endpoint';

export class ActivitySender {
  static intervalMs = 1_000;
  static maxBatch = 50;
  static maxBytes = 240 * 1024;
  static maxQueue = 500;
  static retryDelayMs = 500;
  static drainMs = 3_000;

  private queue: ActivityEvent[] = [];
  private timer?: ReturnType<typeof setTimeout>;
  private sending?: Promise<void>;
  private disabled = false;
  private dropped = 0;
  private readonly endpoint: HubEndpoint;
  private readonly failures: FailureLog;

  constructor(
    mcpUrl: string,
    token: string,
    private readonly agent: string,
    private readonly enabled = true,
  ) {
    this.endpoint = new HubEndpoint(mcpUrl, 'activity', token);
    this.failures = new FailureLog(agent);
  }

  get url(): string {
    return this.endpoint.url;
  }

  get active(): boolean {
    return this.enabled && !this.disabled;
  }
  get pending(): number {
    return this.queue.length;
  }

  push(e: ActivityEvent) {
    try {
      if (!this.active) return;
      this.queue.push(e);
      if (this.queue.length > ActivitySender.maxQueue) {
        this.dropped += this.queue.length - ActivitySender.maxQueue;
        this.queue.splice(0, this.queue.length - ActivitySender.maxQueue);
      }
      if (this.queue.length >= ActivitySender.maxBatch) this.flushNow();
      else
        this.timer ??= setTimeout(() => {
          this.timer = undefined;
          this.kick();
        }, ActivitySender.intervalMs);
    } catch (err) {
      this.internalError('push', err);
    }
  }

  flushNow() {
    this.clearTimer();
    this.kick();
  }

  private kick() {
    try {
      void this.flush().catch((err) => this.internalError('flush', err));
    } catch (err) {
      this.internalError('flush', err);
    }
  }

  async drain(timeoutMs = ActivitySender.drainMs): Promise<void> {
    this.clearTimer();
    let timeout: ReturnType<typeof setTimeout> | undefined;
    const deadline = Date.now() + timeoutMs;
    const all = (async () => {
      while (this.active && (this.queue.length > 0 || this.sending) && Date.now() < deadline) await this.flush();
    })();
    await Promise.race([
      all,
      new Promise<void>((r) => {
        timeout = setTimeout(r, timeoutMs);
      }),
    ]);
    clearTimeout(timeout);
    this.queue = [];
  }

  stop() {
    this.clearTimer();
    this.queue = [];
  }

  private clearTimer() {
    clearTimeout(this.timer);
    this.timer = undefined;
  }

  private flush(): Promise<void> {
    if (this.sending) return this.sending;
    if (!this.active || this.queue.length === 0) return Promise.resolve();
    return (this.sending = Promise.resolve().then(() => this.pump()));
  }

  private async pump(): Promise<void> {
    try {
      while (this.active && this.queue.length > 0) await this.send(this.takeBatch());
    } finally {
      this.sending = undefined;
    }
  }

  private takeBatch(): ActivityEvent[] {
    let bytes = 0,
      n = 0;
    while (n < this.queue.length && n < ActivitySender.maxBatch) {
      const size = Buffer.byteLength(JSON.stringify(this.queue[n])) + 1;
      if (n > 0 && bytes + size > ActivitySender.maxBytes) break;
      bytes += size;
      n++;
    }
    return this.queue.splice(0, n);
  }

  private async send(events: ActivityEvent[]): Promise<void> {
    let outcome = await this.endpoint.post({ events }, SEND_TIMEOUT_MS);
    if (outcome.status !== 'ok' && isTransient(outcome)) {
      await new Promise((r) => setTimeout(r, ActivitySender.retryDelayMs));
      outcome = await this.endpoint.post({ events }, SEND_TIMEOUT_MS);
    }
    if (outcome.status === 'ok') {
      this.failures.recovered('gửi hoạt động xem trực tiếp đã chạy lại');
      this.reportDropped();
      return;
    }
    if (outcome.status === 'denied') {
      this.disabled = true;
      this.queue = [];
      log(
        'warn',
        'OfficeHub không nhận hoạt động xem trực tiếp — ngừng gửi (tài khoản chưa được HR đánh dấu là bot?)',
        { agent: this.agent, status: outcome.code },
      );
      return;
    }
    const hint =
      outcome.status === 'missing'
        ? 'OfficeHub chưa có endpoint /mcp/activity — deploy bản mới + nginx chuyển tiếp'
        : 'gửi hoạt động xem trực tiếp lỗi — bỏ lô';
    this.failures.warn(failureKey(outcome), hint, { events: events.length });
  }

  private reportDropped() {
    if (!this.dropped) return;
    log('warn', 'hàng chờ hoạt động xem trực tiếp đầy — đã bỏ sự kiện cũ', {
      agent: this.agent,
      dropped: this.dropped,
    });
    this.dropped = 0;
  }

  private internalError(where: 'push' | 'flush', err: unknown) {
    this.failures.warn(where, `gửi hoạt động xem trực tiếp lỗi nội bộ: ${errText(err)}`, { events: 0 });
  }
}

const SEND_TIMEOUT_MS = 5_000;

export const activityUrl = (mcpUrl: string) => hubUrl(mcpUrl, 'activity');
