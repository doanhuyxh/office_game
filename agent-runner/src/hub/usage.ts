import { hostname } from 'node:os';
import { log } from '../log';
import { type Job, reportKind, type Store, taskIdOf } from '../store';
import { FailureLog, failureKey, HubEndpoint, hubUrl } from './endpoint';
import type { ModelUse } from '../executor/types';

export const USAGE_MAX_SESSIONS = 50;
const MAX_MODELS = 20,
  MAX_MODEL = 100,
  MAX_TASK_CODE = 50,
  MAX_EXECUTOR = 30;

export const USAGE_RETRY_MS = 5 * 60_000;

export interface AiUsageModel {
  model: string | null;
  inputTokens: number | null;
  outputTokens: number | null;
  cacheReadTokens: number | null;
  cacheWriteTokens: number | null;
  costUsd: number | null;
}

export interface AiUsageSession {
  sourceId: string;
  kind: 'task' | 'chat' | 'meeting' | 'other';
  taskId?: string;
  projectId?: string;
  taskCode?: string;
  executor?: string;
  status: 'done' | 'failed';
  startedAt: string;
  finishedAt: string;
  turns: number | null;
  costUsd: number | null;
  models?: AiUsageModel[];
}

const GUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function sourceHost(name = hostname()): string {
  return (
    name
      .trim()
      .replace(/[:\s]+/g, '-')
      .slice(0, 40) || 'runner'
  );
}

export function sourceId(job: Pick<Job, 'id' | 'agent'>, host: string, dbId: string): string {
  return `${host}:${dbId}:${job.agent}:${job.id}`;
}

const num = (x: unknown): number | null => (typeof x === 'number' && Number.isFinite(x) ? x : null);
const tokens = (x: unknown): number | null => {
  const n = num(x);
  return n === null ? null : Math.max(0, Math.round(n));
};

export function splitInput(total: number | null, read: number | null, write: number | null) {
  if (read === null && write === null) return { inputTokens: total, cacheReadTokens: null, cacheWriteTokens: null };
  return {
    inputTokens: total === null ? null : Math.max(0, total - (read ?? 0) - (write ?? 0)),
    cacheReadTokens: read,
    cacheWriteTokens: write,
  };
}

export function usageModels(job: Job): AiUsageModel[] | undefined {
  let usage: Record<string, ModelUse> | undefined;
  try {
    usage = job.model_usage ? JSON.parse(job.model_usage) : undefined;
  } catch {
    usage = undefined;
  }
  const rows = Object.entries(usage ?? {})
    .filter(([n]) => n.trim())
    .slice(0, MAX_MODELS)
    .map(
      ([name, u]): AiUsageModel => ({
        model: name.trim().slice(0, MAX_MODEL),
        ...splitInput(tokens(u?.inputTokens), tokens(u?.cacheReadTokens), tokens(u?.cacheWriteTokens)),
        outputTokens: tokens(u?.outputTokens),
        costUsd: num(u?.costUsd),
      }),
    );
  if (rows.length) return rows;
  const model = job.model?.replace(/\s*\(cấu hình\)$/, '').trim();
  if (!model) return undefined;
  return [
    {
      model: model.slice(0, MAX_MODEL),
      ...splitInput(tokens(job.input_tokens), tokens(job.cache_read_tokens), tokens(job.cache_write_tokens)),
      outputTokens: tokens(job.output_tokens),
      costUsd: num(job.cost_usd),
    },
  ];
}

export function usageSession(job: Job, host: string, dbId: string, fallbackExecutor?: string): AiUsageSession {
  const kind = reportKind(job.kind) as AiUsageSession['kind'];
  const s: AiUsageSession = {
    sourceId: sourceId(job, host, dbId),
    kind,
    status: job.status === 'done' ? 'done' : 'failed',
    startedAt: job.started_at ?? job.finished_at ?? job.created_at,
    finishedAt: job.finished_at ?? job.created_at,
    turns: job.turns ?? null,
    costUsd: num(job.cost_usd),
  };
  if (kind === 'task') {
    const taskId = taskIdOf(job);
    if (taskId && GUID.test(taskId)) s.taskId = taskId;
    if (GUID.test(job.project_id)) s.projectId = job.project_id;
    if (job.label.trim()) s.taskCode = job.label.trim().slice(0, MAX_TASK_CODE);
  }
  const executor = (job.executor ?? fallbackExecutor)?.trim();
  if (executor) s.executor = executor.slice(0, MAX_EXECUTOR);
  const models = usageModels(job);
  if (models) s.models = models;
  return s;
}

export const usageUrl = (mcpUrl: string) => hubUrl(mcpUrl, 'usage');

export interface UsageFlushResult {
  sent: number;
  rejected: number;
  stopped?: string;
}

export class UsageReporter {
  private disabled = false;
  private sending?: Promise<UsageFlushResult>;
  private again = false;
  private readonly endpoint: HubEndpoint;
  private readonly failures: FailureLog;

  constructor(
    mcpUrl: string,
    token: string,
    readonly agent: string,
    private readonly store: Store,
    private readonly source: { host: string; dbId: string; executor?: string },
  ) {
    this.endpoint = new HubEndpoint(mcpUrl, 'usage', token);
    this.failures = new FailureLog(agent);
  }

  get url(): string {
    return this.endpoint.url;
  }

  get isDisabled() {
    return this.disabled;
  }

  flush(o: { all?: boolean; sinceIso?: string } = {}): Promise<UsageFlushResult> {
    if (this.sending) {
      this.again = true;
      return this.sending;
    }
    this.sending = (async () => {
      let total: UsageFlushResult = { sent: 0, rejected: 0 };
      do {
        this.again = false;
        const r = await this.flushOnce(o);
        total = { sent: total.sent + r.sent, rejected: total.rejected + r.rejected, stopped: r.stopped };
      } while (this.again && !total.stopped);
      return total;
    })().finally(() => {
      this.sending = undefined;
    });
    return this.sending;
  }

  private async flushOnce(o: { all?: boolean; sinceIso?: string }): Promise<UsageFlushResult> {
    const out: UsageFlushResult = { sent: 0, rejected: 0 };
    let afterId = 0;
    while (!this.disabled) {
      const jobs = this.store.pendingUsage(this.agent, {
        afterId,
        limit: USAGE_MAX_SESSIONS,
        all: o.all,
        sinceIso: o.sinceIso,
      });
      if (!jobs.length) break;
      afterId = jobs.at(-1)!.id;
      const r = await this.send(jobs);
      if (r.status === 'ok') {
        this.store.markUsageSent(jobs.map((j) => j.id));
        out.sent += jobs.length;
        continue;
      }
      if (r.status !== 'invalid') {
        out.stopped = r.detail;
        break;
      }
      for (const j of jobs) {
        const one = jobs.length === 1 ? r : await this.send([j]);
        if (one.status === 'ok') {
          this.store.markUsageSent([j.id]);
          out.sent++;
          continue;
        }
        if (one.status !== 'invalid') {
          out.stopped = one.detail;
          return out;
        }
        this.store.markUsageRejected(j.id, one.detail);
        out.rejected++;
        log('warn', 'OfficeHub từ chối mức dùng AI của phiên — bỏ qua (usage push để thử lại)', {
          agent: this.agent,
          job: j.id,
          error: one.detail,
        });
      }
    }
    if (out.sent) this.failures.recovered('gửi mức dùng AI đã chạy lại');
    return out;
  }

  private async send(jobs: Job[]): Promise<SendResult> {
    const body = {
      sessions: jobs.map((j) => usageSession(j, this.source.host, this.source.dbId, this.source.executor)),
    };
    const outcome = await this.endpoint.post(body, SEND_TIMEOUT_MS);
    if (outcome.status === 'ok') {
      const accepted = (await outcome.response.json().catch(() => undefined)) as
        | { accepted?: number; created?: number; updated?: number }
        | undefined;
      log('info', 'đã gửi mức dùng AI', {
        agent: this.agent,
        sessions: jobs.length,
        created: accepted?.created,
        updated: accepted?.updated,
      });
      return { status: 'ok', detail: '' };
    }
    const codeAndDetail = `${outcome.code ?? ''} ${outcome.detail}`.trim();
    if (outcome.status === 'invalid') return { status: 'invalid', detail: codeAndDetail };
    if (outcome.status === 'denied') {
      this.disabled = true;
      log(
        'warn',
        'OfficeHub không nhận mức dùng AI — ngừng gửi cho agent này (token sai / tài khoản chưa được HR đánh dấu là bot?)',
        { agent: this.agent, status: outcome.code, error: outcome.detail },
      );
      return { status: 'denied', detail: codeAndDetail };
    }
    if (outcome.status === 'missing')
      return this.retryLater(
        failureKey(outcome),
        'OfficeHub chưa có endpoint mức dùng AI — deploy bản mới + nginx `location = /mcp/usage`; runner giữ phiên và thử lại sau',
      );
    const key = outcome.code === undefined ? outcome.detail : `${failureKey(outcome)} ${outcome.detail}`.trim();
    return this.retryLater(key, 'gửi mức dùng AI lỗi — thử lại sau');
  }

  private retryLater(key: string, message: string): SendResult {
    this.failures.warn(key, message);
    return { status: 'retry', detail: key };
  }
}

interface SendResult {
  status: 'ok' | 'invalid' | 'retry' | 'denied';
  detail: string;
}

const SEND_TIMEOUT_MS = 20_000;
