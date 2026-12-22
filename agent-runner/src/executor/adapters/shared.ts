import { readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import type { ExecutorConfig } from '../../config';

export const str = (v: unknown) => (typeof v === 'string' ? v : '');

export function jsonLine(line: string): any {
  if (!line.startsWith('{')) return undefined;
  try {
    return JSON.parse(line);
  } catch {
    return undefined;
  }
}

export interface McpServer {
  name: string;
  url: string;
  bearerEnv?: string;
}

export function readMcpServers(mcpConfigFile: string): McpServer[] {
  let servers: Record<string, any> = {};
  try {
    servers = JSON.parse(readFileSync(mcpConfigFile, 'utf8'))?.mcpServers ?? {};
  } catch {
    return [];
  }
  const out: McpServer[] = [];
  for (const [name, s] of Object.entries(servers)) {
    if (!/^[A-Za-z0-9_-]+$/.test(name) || typeof s?.url !== 'string') continue;
    const bearer = /^Bearer \$\{([A-Za-z_][A-Za-z0-9_]*)\}$/.exec(str(s.headers?.Authorization));
    out.push({ name, url: s.url, ...(bearer ? { bearerEnv: bearer[1]! } : {}) });
  }
  return out;
}

export const execHome = (exec: ExecutorConfig) => exec.home ?? process.env.HOME ?? homedir();

export function readJsonObject(file: string): Record<string, unknown> {
  try {
    const parsed = JSON.parse(readFileSync(file, 'utf8'));
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
  } catch {
    return {};
  }
}

export const jsonObject = (v: unknown): Record<string, unknown> =>
  v && typeof v === 'object' && !Array.isArray(v) ? { ...(v as Record<string, unknown>) } : {};

export function ignoredLimitsWarning(exec: ExecutorConfig, cli: string): string | undefined {
  const ignored = [
    exec.maxBudgetUsd !== undefined || exec.light?.maxBudgetUsd !== undefined ? 'max_budget_usd' : '',
    exec.maxTurns !== undefined || exec.light?.maxTurns !== undefined ? 'max_turns' : '',
  ].filter(Boolean);
  return ignored.length
    ? `${ignored.join(', ')} không có tác dụng với ${cli} (CLI không có trần này) — chỉ timeout_min chặn phiên`
    : undefined;
}

export const sharedHomeWarning = (home: string) =>
  `chưa đặt executor.home — CLI dùng HOME của runner (${home}); nên dùng HOME riêng, sạch cho agent`;
