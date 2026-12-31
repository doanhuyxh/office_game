export const USAGE_LIMIT = 'usage_limit';

export interface UsageLimit {
  retryAt?: Date;
}

const LIMIT_TEXT =
  /usage limit|rate limit|hit your limit|limit reached|quota|out of (extra )?usage|credit balance is too low|insufficient credits/i;
const EPOCH = /\|(\d{10})\b/;
const CLOCK = /(?:try again at|resets(?: at)?)\s+(\d{1,2})(?::(\d{2}))?\s*([ap])\.?m\b/i;

export function usageLimit(message: string | undefined, now = new Date()): UsageLimit | undefined {
  if (!message || !LIMIT_TEXT.test(message)) return undefined;
  const epoch = EPOCH.exec(message);
  if (epoch) return { retryAt: new Date(Number(epoch[1]) * 1000) };
  const clock = CLOCK.exec(message);
  if (!clock) return {};
  const hour = (Number(clock[1]) % 12) + (clock[3]!.toLowerCase() === 'p' ? 12 : 0);
  const at = new Date(now);
  at.setHours(hour, Number(clock[2] ?? 0), 0, 0);
  if (at.getTime() <= now.getTime()) at.setDate(at.getDate() + 1);
  return { retryAt: at };
}

export function markUsageLimit(
  r: { errorKind?: string; retryAt?: string },
  message: string | undefined,
  httpStatus?: number,
): boolean {
  const limit = usageLimit(message) ?? (httpStatus === 429 ? {} : undefined);
  if (!limit) return false;
  r.errorKind = USAGE_LIMIT;
  r.retryAt = limit.retryAt?.toISOString();
  return true;
}
