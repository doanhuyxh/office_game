import type { ModelUse } from './types';

/* Claude Code: `system/init` chỉ lặp lại tên model được yêu cầu (kể cả tên sai); model thật nằm trong `modelUsage` của sự kiện `result`. */

export function readModelUsage(u: unknown): Record<string, ModelUse> | undefined {
  if (!u || typeof u !== 'object') return undefined;
  const out: Record<string, ModelUse> = {};
  for (const [name, v] of Object.entries(u as Record<string, any>)) {
    if (!v || typeof v !== 'object') continue;
    const num = (x: unknown) => (typeof x === 'number' ? x : undefined);
    const input = num(v.inputTokens),
      read = num(v.cacheReadInputTokens),
      write = num(v.cacheCreationInputTokens);
    const use: ModelUse = {
      costUsd: num(v.costUSD),
      inputTokens:
        input === undefined && read === undefined && write === undefined
          ? undefined
          : (input ?? 0) + (read ?? 0) + (write ?? 0),
      outputTokens: num(v.outputTokens),
    };
    if (read !== undefined) use.cacheReadTokens = read;
    if (write !== undefined) use.cacheWriteTokens = write;
    out[name] = use;
  }
  return Object.keys(out).length ? out : undefined;
}

export function mainModel(
  initModel: string | undefined,
  usage: Record<string, ModelUse> | undefined,
): string | undefined {
  const names = Object.keys(usage ?? {});
  if (names.length === 0) return initModel;
  if (initModel && names.includes(initModel)) return initModel;
  const score = (n: string) =>
    [usage![n]!.costUsd ?? 0, (usage![n]!.inputTokens ?? 0) + (usage![n]!.outputTokens ?? 0)] as const;
  return names.sort((a, b) => score(b)[0] - score(a)[0] || score(b)[1] - score(a)[1])[0];
}

export function sideModels(
  main: string | undefined,
  usage: Record<string, ModelUse> | undefined,
): [string, ModelUse][] {
  return Object.entries(usage ?? {}).filter(([n]) => n !== main);
}

export function modelMatches(configured: string | undefined, actual: string | undefined): boolean {
  if (!configured || !actual) return true;
  const c = configured
    .replace(/\[.*\]$/, '')
    .trim()
    .toLowerCase();
  const a = actual
    .replace(/\[.*\]$/, '')
    .trim()
    .toLowerCase();
  return !c || a === c || a.includes(c);
}

export function modelLine(
  r: { model?: string; modelFromConfig?: boolean; modelUsage?: Record<string, ModelUse> },
  configured?: string,
): string {
  if (!r.model) return configured ? `${configured} (cấu hình)` : 'không rõ (mặc định của CLI)';
  let s = r.model + (r.modelFromConfig ? ' (cấu hình)' : '');
  const side = sideModels(r.model, r.modelUsage);
  if (side.length)
    s += ` · phụ: ${side.map(([n, u]) => (u.costUsd !== undefined ? `${n} ($${u.costUsd.toFixed(2)})` : n)).join(', ')}`;
  if (!r.modelFromConfig && !modelMatches(configured, r.model)) s += ` ⚠ khác cấu hình (${configured})`;
  return s;
}
