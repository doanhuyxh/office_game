import { workspaceFor } from '../config';
import type { AgentState } from '../core/agent';
import { limitRepeat, retryClock, usageLimited } from '../core/limit';
import { firstLine, RunnerStopped, succeeded } from '../core/session';
import { modelLine } from '../executor/model';
import type { RunOutcome } from '../executor/run';
import { log, redact } from '../log';
import { buildPrompt } from '../prompt';
import type { Job } from '../store';
import { checkTask } from '../validator';
import { type PreparedWorkspace, WorkspaceRefused, workspaces } from '../workspace';
import { type JobHandler, type JobServices, noWorkspaceReason, skipJob, type WakeOf } from './handler';

interface DeskNote {
  task: string;
  failure?: string;
}

export function taskJobs(services: JobServices): JobHandler<WakeOf<'task'>> {
  const { config, store, sessions } = services;

  async function work(s: AgentState, job: Job, signal: AbortSignal, desk: DeskNote) {
    const wake: WakeOf<'task'> = {
      kind: 'task',
      employee_code: job.agent,
      project_id: job.project_id,
      task_id: job.key,
      task_code: job.label,
    };
    const checked = checkTask(await s.hub.getTask(job.key), wake, s.employeeId!);
    if (!checked.ok) return skipJob(store, job, checked.reason);
    const { title, dependsOn, blocks } = checked.value;
    if (title.trim()) desk.task = `${job.label} · ${title.trim()}`;
    const place = workspaceFor(s.cfg, job.project_id);
    if (!place) {
      const reason = noWorkspaceReason(s.cfg, job);
      store.finish(job.id, 'skipped', { reason });
      desk.failure = 'Không chạy được';
      await s.hub.comment(job.key, `**🤖 agent-runner** (${job.agent}) — KHÔNG chạy: ${reason}`);
      log('warn', 'bỏ job — dự án chưa gắn repo', { job: job.id, task: job.label, reason });
      return;
    }
    s.presence.working(job.label, title);

    const strategy = workspaces[place.workspace.mode];
    let ws: PreparedWorkspace;
    try {
      ws = await strategy.prepare({ config, agent: s.cfg, place, git: services.gitFor(s.cfg, place) }, job);
    } catch (e) {
      if (!(e instanceof WorkspaceRefused)) throw e;
      store.finish(job.id, 'skipped', { reason: e.message });
      desk.failure = 'Không chạy được';
      await s.hub.comment(job.key, `**🤖 agent-runner** (${job.agent}) — KHÔNG chạy: ${e.message}`);
      log('warn', 'bỏ job — workspace chưa sẵn sàng', { job: job.id, task: job.label, reason: e.message });
      return;
    }

    const workedBefore = !!store.session(job.key);
    const resume = await sessions.resumeFor(s, job, ws.path);
    const continued = !resume && (ws.hasHistory || workedBefore);
    const shell = strategy.mode === 'none' && place.workspace.builtinTools;
    const out = await sessions.run(s, job, signal, {
      cwd: ws.path,
      prompt: buildPrompt(wake, {
        mode: strategy.mode,
        branch: ws.branch,
        repos: ws.repos,
        resumed: !!resume,
        continued,
        shell,
        related: { dependsOn, blocks },
      }),
      resume,
      noBuiltinTools: strategy.noBuiltinTools && !shell,
      presence: true,
      label: `${job.label} · ${title}`,
    });
    sessions.record(s, job, out, { cwd: ws.path, branch: ws.branch, resumed: !!resume });

    const published = await ws.publish(`${job.label}: ${title}`.slice(0, 200));
    const ok = succeeded(out);
    desk.failure = ok ? published.failure : presenceFailure(out);
    const comment = resultComment(job, out, published.prUrl, published.note, ok, s.cfg.executor.model);
    if (!limitRepeat(job, out)) await s.hub.comment(job.key, comment);
    sessions.finish(s, job, out, { note: published.note, prUrl: published.prUrl ?? published.prUrls?.join(' ') });
  }

  return {
    kind: 'task',
    text: {
      skipped: 'bỏ qua việc',
      checkFailed: 'không kiểm tra được việc — bỏ qua',
      queued: 'xếp hàng việc',
      merged: 'việc đã có job đang chờ / chạy',
    },
    key: (wake) => wake.task_id,
    label: (wake) => wake.task_code,
    projectId: (wake) => wake.project_id,

    async admit(s, wake) {
      return checkTask(await s.hub.getTask(wake.task_id), wake, s.employeeId!);
    },

    async run(s, job, signal) {
      const desk: DeskNote = { task: job.label };
      try {
        await work(s, job, signal, desk);
        if (store.getJob(job.id)?.rerun) {
          log('info', 'có tin đánh thức mới giữa phiên — kiểm tra lại việc', { job: job.id, task: job.label });
          await services.accept(s, {
            kind: 'task',
            employee_code: job.agent,
            project_id: job.project_id,
            task_id: job.key,
            task_code: job.label,
          });
        }
      } catch (e) {
        if (!(e instanceof RunnerStopped)) desk.failure = 'Runner lỗi';
        throw e;
      } finally {
        if (desk.failure)
          s.presence.error(desk.failure, { task: desk.task, taskId: job.key, projectId: job.project_id });
        else s.presence.idle();
      }
    },
  };
}

export function presenceFailure(out: Pick<RunOutcome, 'exitCode' | 'timedOut' | 'isError' | 'errorKind'>): string {
  if (out.timedOut) return 'Hết giờ';
  if (usageLimited(out)) return 'Hết hạn mức AI';
  return out.isError ? 'CLI báo lỗi' : `Mã thoát ${out.exitCode}`;
}

export function resultComment(
  job: Pick<Job, 'agent'>,
  out: RunOutcome,
  prUrl: string | undefined,
  note: string,
  ok: boolean,
  configuredModel?: string,
): string {
  const limited = !ok && usageLimited(out);
  const status = ok
    ? 'phiên kết thúc'
    : out.timedOut
      ? 'HẾT GIỜ, đã dừng phiên'
      : limited
        ? `HẾT HẠN MỨC AI${out.retryAt ? `, runner tự chạy lại sau ${retryClock(out.retryAt)}` : ''}`
        : 'phiên lỗi';
  const error = !ok && out.isError ? redact(firstLine(out.summary)) : '';
  const duration = `${Math.round(out.durationSec / 60)} phút${out.turns ? ` · ${out.turns} lượt` : ''}`;
  const lines = [
    `**🤖 agent-runner** (${job.agent}) — ${status}`,
    prUrl ? `- PR: ${prUrl}` : null,
    `- Thời gian: ${duration}`,
    `- Model: ${modelLine(out, configuredModel)}`,
    out.costUsd !== undefined ? `- Chi phí: ${costText(out)}` : null,
    out.costUsd === undefined && out.inputTokens ? `- Token: ${tokenText(out)}` : null,
    error ? `- Lỗi CLI: ${error}` : null,
    note ? `- ${note}` : null,
  ];
  return lines.filter(Boolean).join('\n');
}

function costText(out: RunOutcome): string {
  const cost = `$${(out.costUsd ?? 0).toFixed(2)}`;
  return out.inputTokens ? `${cost} · ${tokenText(out)}` : cost;
}

function tokenText(out: RunOutcome): string {
  const tokens = (n: number) => n.toLocaleString('en');
  const cached = out.cacheReadTokens ? ` (${tokens(out.cacheReadTokens)} đọc từ cache)` : '';
  return `${tokens(out.inputTokens ?? 0)} token vào${out.costUsd === undefined ? cached : ''} / ${tokens(out.outputTokens ?? 0)} ra`;
}
