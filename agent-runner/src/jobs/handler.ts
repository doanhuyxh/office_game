import { type AgentConfig, declaredProject, type ProjectWorkspace, type RunnerConfig } from '../config';
import type { AgentState } from '../core/agent';
import type { Sessions } from '../core/session';
import { log } from '../log';
import type { Job, Store } from '../store';
import type { Wake } from '../validator';
import type { Git } from '../workspace';

export type WakeOf<K extends Wake['kind']> = Extract<Wake, { kind: K }>;

export type Admission = { ok: true } | { ok: false; reason: string; warning?: string };

export interface IntakeText {
  skipped: string;
  checkFailed: string;
  queued: string;
  merged: string;
}

export interface JobServices {
  config: RunnerConfig;
  store: Store;
  sessions: Sessions;
  gitFor(agent: AgentConfig, place?: ProjectWorkspace): Git;
  commitWait(): { pollMs: number; maxMs: number };
  accept(s: AgentState, wake: Wake): Promise<number | null>;
}

export interface JobHandler<W extends Wake = Wake> {
  kind: W['kind'];
  text: IntakeText;
  runsDuringMeeting?: boolean;
  key(wake: W, agent: string): string;
  label(wake: W): string;
  projectId(wake: W): string;
  admit(s: AgentState, wake: W): Promise<Admission>;
  run(s: AgentState, job: Job, signal: AbortSignal): Promise<void>;
}

export function skipJob(store: Store, job: Job, reason: string) {
  store.finish(job.id, 'skipped', { reason });
  log('info', 'bỏ job', { job: job.id, reason });
}

export function noWorkspaceReason(agent: AgentConfig, job: Pick<Job, 'project_id' | 'label'>): string {
  const declared = declaredProject(agent, job.project_id);
  if (declared?.problem)
    return `dự án ${declared.projectCode} đang tắt trên máy chạy agent (${declared.problem}) — sửa rồi khởi động lại runner`;
  return `dự án ${job.label.replace(/-\d+$/, '').toUpperCase()} chưa gắn repo trên máy chạy agent (agents.yaml → projects)`;
}

export const agentScopedKey = (agent: string, id: string) => `${agent}:${id}`;

export const scopedId = (job: Pick<Job, 'key'>) => job.key.slice(job.key.indexOf(':') + 1);
