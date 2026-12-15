import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { agentWorkspaces, type RunnerConfig } from '../config';
import { jobDir } from '../core/paths';
import type { Finding } from '../doctor/finding';
import type { Runner } from '../runner';
import { currentKind, type Job, type KindCost, type Store } from '../store';

/** Dữ liệu cho giao diện web (TEST-296): đổi từ Store / Runner sang dạng trang cần — không có token, không có đường dẫn file tạm. */

/** Lệch giờ Việt Nam so với UTC (phút) — "hôm nay", ngày của biểu đồ chi phí. */
export const VN_OFFSET_MIN = 420;
const DAY_MS = 86_400_000;

/** Nửa đêm hôm nay (giờ Việt Nam) lùi `days - 1` ngày, dạng ISO UTC. */
export function vnDayStart(days = 1, now = Date.now()): string {
  const local = now + VN_OFFSET_MIN * 60_000;
  const midnight = local - (local % DAY_MS) - (days - 1) * DAY_MS;
  return new Date(midnight - VN_OFFSET_MIN * 60_000).toISOString();
}

export interface JobView {
  id: number;
  agent: string;
  label: string;
  kind: string;
  status: Job['status'];
  reason: string | null;
  createdAt: string;
  startedAt: string | null;
  finishedAt: string | null;
  turns: number | null;
  cost: number | null;
  pr: string | null;
  model: string | null;
  inputTokens: number | null;
  outputTokens: number | null;
  cacheRead: number | null;
  cacheWrite: number | null;
  notBefore: string | null;
}

export const jobView = (j: Job): JobView => ({
  id: j.id,
  agent: j.agent,
  label: j.label,
  kind: currentKind(j.kind ?? 'task'),
  status: j.status,
  reason: j.reason,
  createdAt: j.created_at,
  startedAt: j.started_at,
  finishedAt: j.finished_at,
  turns: j.turns,
  cost: j.cost_usd,
  pr: j.pr_url,
  model: j.model,
  inputTokens: j.input_tokens,
  outputTokens: j.output_tokens,
  cacheRead: j.cache_read_tokens,
  cacheWrite: j.cache_write_tokens,
  notBefore: j.not_before,
});

/**
 * Trạng thái agent trên thẻ Tổng quan / cột Trực tiếp: chạy / rảnh / tắt (lỗi kiểm tra) / chưa chạy (runner tắt). Lệnh `ui` đọc chung runner.db
 * với dịch vụ đang chạy (nếu có) → job `running` trong DB vẫn hiện là đang chạy.
 */
export type AgentStateKind = 'run' | 'idle' | 'off' | 'stopped';

export interface AgentCard {
  code: string;
  name?: string;
  bot: string;
  cli: string;
  model?: string;
  modes: string[];
  projects: string[];
  state: AgentStateKind;
  problem?: string;
  running?: JobView;
  queued: number;
}

export function agentCards(runner: Runner, store: Store): AgentCard[] {
  const live = !!runner.startedAt;
  const queued = new Map<string, number>();
  for (const j of store.listJobs({ status: 'queued', limit: 1000 }).jobs)
    queued.set(j.agent, (queued.get(j.agent) ?? 0) + 1);
  return [...runner.agents.values()].map((s) => {
    const run = store.runningJob(s.cfg.employeeCode);
    const state: AgentStateKind = run ? 'run' : !live ? 'stopped' : s.enabled ? 'idle' : 'off';
    return {
      code: s.cfg.employeeCode,
      name: s.employeeName,
      bot: s.cfg.telegramBot,
      cli: s.cfg.executor.kind,
      model: s.model ?? s.cfg.executor.model,
      modes: [...new Set(agentWorkspaces(s.cfg).map((w) => w.workspace.mode))],
      projects: s.cfg.projects.map((p) => p.projectCode),
      state,
      problem: live && !s.enabled ? s.problem : undefined,
      running: run ? jobView(run) : undefined,
      queued: queued.get(s.cfg.employeeCode) ?? 0,
    };
  });
}

/** "Hoạt động gần đây": job mới nhất → một dòng (bắt đầu / xong / lỗi / bỏ qua / chờ). */
export function recentFeed(store: Store, limit = 10) {
  return store.listJobs({ limit }).jobs.map((j) => {
    const at = j.finished_at ?? j.started_at ?? j.created_at;
    const cost = j.cost_usd != null ? ` · $${j.cost_usd.toFixed(2)}` : '';
    const text =
      j.status === 'running'
        ? `Bắt đầu ${j.label}`
        : j.status === 'queued'
          ? `Chờ ${j.label}`
          : j.status === 'done'
            ? `Xong ${j.label}${cost}`
            : j.status === 'failed'
              ? `Lỗi ${j.label}${j.reason ? `: ${j.reason}` : ''}`
              : `Bỏ qua ${j.label}${j.reason ? `: ${j.reason}` : ''}`;
    return { at, agent: j.agent, text, bad: j.status === 'failed' };
  });
}

/** Đuôi `activity.log` của job (bản đọc được của thao tác agent); không có → []. */
export function jobLog(config: RunnerConfig, id: number, maxLines = 500): string[] {
  const f = join(jobDir(config.dataDir, id), 'activity.log');
  if (!existsSync(f)) return [];
  const lines = readFileSync(f, 'utf8').split('\n').filter(Boolean);
  return lines.slice(-maxLines);
}

const sumCost = (rows: { cost: number | null }[]) => rows.reduce((a, r) => a + (r.cost ?? 0), 0);

/** Bảng chi phí: hàng = agent / loại / model; tỉ lệ đọc cache như `report`. */
const costRow = (name: string, r: KindCost) => ({
  name,
  cost: r.cost ?? 0,
  jobs: r.jobs,
  input: Math.max(0, (r.input ?? 0) - (r.cache_read ?? 0) - (r.cache_write ?? 0)),
  output: r.output ?? 0,
  cacheWrite: r.cache_write ?? 0,
  cacheRead: r.cache_read ?? 0,
});

export function costs(store: Store, days: number) {
  const since = vnDayStart(days);
  const kinds = store.costsByKind(since);
  const byAgent = store.costsByAgent(since);
  const totalInput = kinds.reduce((a, r) => a + (r.input ?? 0), 0);
  const read = kinds.reduce((a, r) => a + (r.cache_read ?? 0), 0);
  const withCache = kinds.reduce((a, r) => a + (r.input_with_cache ?? 0), 0);
  const out = kinds.reduce((a, r) => a + (r.output ?? 0), 0);
  // gộp loại cũ review / deploy vào "theo dõi"
  const kindMap = new Map<string, KindCost>();
  for (const r of kinds) {
    const k = currentKind(r.kind as Job['kind']);
    const prev = kindMap.get(k);
    kindMap.set(
      k,
      prev
        ? {
            ...prev,
            jobs: prev.jobs + r.jobs,
            cost: (prev.cost ?? 0) + (r.cost ?? 0),
            input: (prev.input ?? 0) + (r.input ?? 0),
            output: (prev.output ?? 0) + (r.output ?? 0),
            cache_read: (prev.cache_read ?? 0) + (r.cache_read ?? 0),
            cache_write: (prev.cache_write ?? 0) + (r.cache_write ?? 0),
          }
        : r,
    );
  }
  return {
    days,
    total: sumCost(byAgent),
    jobs: byAgent.reduce((a, r) => a + r.jobs, 0),
    tokens: totalInput + out,
    cacheHit: withCache ? read / withCache : null,
    daily: store.dailyCosts(since, VN_OFFSET_MIN),
    byAgent: byAgent.map((r) => costRow(r.agent, r)),
    byKind: [...kindMap.entries()].map(([k, r]) => costRow(k, r)),
    byModel: store.costsByModelTotal(since).map((r) => costRow(r.model ?? 'không rõ', r)),
    pendingUsage: store.pendingUsageAgents().reduce((a, r) => a + r.n, 0),
  };
}

/** Kết quả doctor theo agent → nhóm (chung / từng phạm vi). */
export function groupFindings(findings: Finding[]) {
  const by = new Map<string, Finding[]>();
  for (const f of findings) {
    const k = f.agent ?? '';
    by.set(k, [...(by.get(k) ?? []), f]);
  }
  return [...by.entries()].map(([agent, list]) => ({ agent, findings: list }));
}
