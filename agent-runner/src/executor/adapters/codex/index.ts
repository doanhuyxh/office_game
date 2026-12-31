import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { markUsageLimit } from '../../limit';
import type { Adapter, ExecContext, ExecResult, ModelOption } from '../../types';
import { ignoredLimitsWarning, jsonLine, readMcpServers, sharedHomeWarning, str } from '../shared';
import { codexActivity, codexEvents } from './events';
import { codexHasSession, codexSessionModel } from './session';

/* Codex (0.170): `exec resume` không có `--sandbox` / `--cd` → tuỳ chọn qua `-c key=value`; không tắt hẳn được shell; `--json` không có model thật. */
const toml = (v: string) => JSON.stringify(v);

export function codexMcpArgs(mcpConfigFile: string): string[] {
  return readMcpServers(mcpConfigFile).flatMap((s) => {
    const at = `mcp_servers.${s.name}`;
    return [
      '-c',
      `${at}.url=${toml(s.url)}`,
      ...(s.bearerEnv ? ['-c', `${at}.bearer_token_env_var=${toml(s.bearerEnv)}`] : []),
      '-c',
      `${at}.default_tools_approval_mode="approve"`,
    ];
  });
}

const TOOL_ITEMS = new Set(['command_execution', 'mcp_tool_call', 'file_change', 'web_search']);

export function parseCodexModels(stdout: string): ModelOption[] {
  const list = jsonLine(stdout)?.models;
  if (!Array.isArray(list)) return [];
  return list
    .filter((m: any) => str(m?.slug) && m.visibility === 'list')
    .sort((a: any, b: any) => (a.priority ?? 0) - (b.priority ?? 0))
    .map((m: any) => ({ id: m.slug, label: str(m.display_name) || undefined }));
}

export const codexAdapter: Adapter = {
  kind: 'codex',
  models: { args: ['debug', 'models'], parse: parseCodexModels },
  caps: { resume: true, toolRestriction: false },
  // `--mcp-config` là cờ của Claude Code: Codex thoát ngay với "unexpected argument" → chặn từ lúc đọc cấu hình.
  configProblems: (exec) =>
    exec.extraArgs.some((x) => x === '--mcp-config' || x.startsWith('--mcp-config='))
      ? ['extra_args có --mcp-config (cờ của Claude Code) — với codex, khai MCP thêm trong <home>/.codex/config.toml']
      : [],
  homeWarnings(exec, home) {
    const warnings: string[] = [];
    if (!exec.home) warnings.push(sharedHomeWarning(home));
    if (!existsSync(join(home, '.codex', 'auth.json')))
      warnings.push(
        `HOME ${home} chưa có .codex/auth.json — chạy \`codex login\` với HOME đó, hoặc đặt CODEX_API_KEY trong env_file`,
      );
    const limits = ignoredLimitsWarning(exec, 'codex');
    if (limits) warnings.push(limits);
    return warnings;
  },
  command(ctx: ExecContext) {
    const e = ctx.exec;
    const args = ['exec'];
    if (ctx.resumeSessionId) args.push('resume');
    args.push('--json', '--skip-git-repo-check', ...codexMcpArgs(ctx.mcpConfigFile));
    if (e.model) args.push('-m', e.model);
    if (ctx.noBuiltinTools) args.push('-c', 'sandbox_mode="read-only"', '-c', 'approval_policy="never"');
    else args.push('--dangerously-bypass-approvals-and-sandbox');
    args.push(...e.extraArgs, '--');
    if (ctx.resumeSessionId) args.push(ctx.resumeSessionId);
    args.push(ctx.prompt);
    return { bin: e.bin, args };
  },
  activity: codexActivity,
  events: codexEvents,
  parseLine(line, r: ExecResult) {
    const m = jsonLine(line);
    if (!m) return;
    if (m.type === 'thread.started' && typeof m.thread_id === 'string') r.sessionId = m.thread_id;
    else if (m.type === 'item.completed' && m.item?.type === 'agent_message' && str(m.item.text))
      r.summary = m.item.text;
    else if (m.type === 'item.completed' && TOOL_ITEMS.has(m.item?.type)) r.turns = (r.turns ?? 0) + 1;
    else if (m.type === 'turn.completed') {
      const u = m.usage ?? {};
      if (typeof u.input_tokens === 'number') r.inputTokens = (r.inputTokens ?? 0) + u.input_tokens;
      if (typeof u.cached_input_tokens === 'number')
        r.cacheReadTokens = (r.cacheReadTokens ?? 0) + u.cached_input_tokens;
      if (typeof u.output_tokens === 'number') r.outputTokens = (r.outputTokens ?? 0) + u.output_tokens;
      r.turns = (r.turns ?? 0) + 1;
      r.isError = false;
    } else if (m.type === 'turn.failed') {
      r.isError = true;
      r.summary = str(m.error?.message) || r.summary;
      if (!markUsageLimit(r, str(m.error?.message))) r.errorKind = 'turn_failed';
    }
  },
  hasSession: codexHasSession,
  finish(_tail, r, home) {
    if (!r.model && r.sessionId && home) r.model = codexSessionModel(home, r.sessionId);
  },
};
