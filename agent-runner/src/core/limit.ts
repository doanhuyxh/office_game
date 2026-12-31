import { USAGE_LIMIT } from '../executor/limit';
import type { RunOutcome } from '../executor/run';
import { USAGE_LIMIT_MARGIN_SEC, USAGE_LIMIT_RETRY_MIN } from '../policy';
import type { Job } from '../store';
import type { AgentState } from './agent';

export const LIMIT_RETRY_REASON = 'hết hạn mức AI — chờ chạy lại';
export const LIMIT_HOLD_REASON = 'agent hết hạn mức AI — chờ mở lại';
export const LIMIT_REASONS = [LIMIT_RETRY_REASON, LIMIT_HOLD_REASON];

export const usageLimited = (out: Pick<RunOutcome, 'isError' | 'errorKind'>) =>
  !!out.isError && out.errorKind === USAGE_LIMIT;

export const limitRepeat = (job: Pick<Job, 'reason'>, out: Pick<RunOutcome, 'isError' | 'errorKind'>) =>
  usageLimited(out) && job.reason === LIMIT_RETRY_REASON;

export function limitedUntil(s: Pick<AgentState, 'limit'>, now = Date.now()): number | undefined {
  return s.limit && s.limit.until > now ? s.limit.until : undefined;
}

export function pauseAgent(s: Pick<AgentState, 'limit'>, retryAt: string | undefined, now = Date.now()): Date {
  const hits = (s.limit?.hits ?? 0) + 1;
  const told = retryAt ? Date.parse(retryAt) + USAGE_LIMIT_MARGIN_SEC * 1000 : Number.NaN;
  const step = USAGE_LIMIT_RETRY_MIN[Math.min(hits, USAGE_LIMIT_RETRY_MIN.length) - 1]!;
  const until = told > now ? told : now + step * 60_000;
  s.limit = { until, hits };
  return new Date(until);
}

export function retryClock(iso: string | undefined): string {
  if (!iso) return '';
  const d = new Date(iso);
  const two = (n: number) => String(n).padStart(2, '0');
  return `${two(d.getHours())}:${two(d.getMinutes())} ${two(d.getDate())}/${two(d.getMonth() + 1)}`;
}
