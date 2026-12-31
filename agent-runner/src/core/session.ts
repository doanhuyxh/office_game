import { appendFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { codeModeFor, type ExecutorConfig, type ProjectWorkspace, type RunnerConfig, workspaceFor } from '../config';
import { type ActivityEvent, sessionEnd, sessionStart } from '../executor/events';
import { modelMatches } from '../executor/model';
import { adapters, type RunOutcome, runExecutor } from '../executor/run';
import { errText, log, redact } from '../log';
import { RESUME_MAX_GAP_MIN } from '../policy';
import { type McpProfile, mcpConfig } from '../prompt';
import { MCP_SYSTEM_PROMPT } from '../prompt/system';
import { type Job, reportKind, type Store } from '../store';
import { AGENT_ENV, buildProjectPlugins, type Git, pluginNames, READONLY_ENV, TASK_ENV } from '../workspace';
import type { AgentState } from './agent';
import { agentEnv } from './env';
import { live } from './live';
import { LIMIT_RETRY_REASON, pauseAgent, retryClock, usageLimited } from './limit';
import { jobDir } from './paths';

export class RunnerStopped extends Error {
  constructor() {
    super('runner dừng giữa phiên');
  }
}

export const succeeded = (out: Pick<RunOutcome, 'exitCode' | 'timedOut' | 'isError'>) =>
  out.exitCode === 0 && !out.timedOut && !out.isError;

export interface SessionRequest {
  cwd: string;
  prompt: string;
  resume?: string;
  exec?: ExecutorConfig;
  noBuiltinTools?: boolean;
  readOnly?: boolean;
  presence: boolean;
  label: string;
}

export interface SessionPlace {
  cwd: string;
  branch?: string;
  resumed: boolean;
}

type JobRef = Pick<Job, 'id' | 'agent' | 'label'>;
const jobFields = (job: JobRef) => ({ job: job.id, agent: job.agent, task: job.label });

export class Sessions {
  constructor(
    private readonly config: RunnerConfig,
    private readonly store: Store,
    private readonly git: Git,
  ) {}

  async run(s: AgentState, job: Job, signal: AbortSignal, request: SessionRequest): Promise<RunOutcome> {
    const dir = jobDir(this.config.dataDir, job.id);
    const exec = request.exec ?? s.cfg.executor;
    const files = this.writeJobFiles(dir, job, request.prompt);
    const place = workspaceFor(s.cfg, job.project_id);
    const env = {
      ...agentEnv(s.cfg, this.git, place?.baseBranch),
      OFFICEHUB_TOKEN: s.cfg.token,
      [AGENT_ENV]: job.agent,
      [TASK_ENV]: job.label,
      ...(request.readOnly ? { [READONLY_ENV]: '1' } : {}),
    };
    const onActivity = this.activityLogger(s, job, dir, request.presence);
    const pluginDirs = await this.projectPlugins(s, job, exec, request, place, dir);
    if (!adapters[exec.kind]?.activity)
      onActivity(`Model ${exec.model ? `${exec.model} (cấu hình)` : 'mặc định của CLI'}`);
    const emit = (e: ActivityEvent) => {
      live.event(job.agent, job.id, job.label, e);
      if (s.activity.active) s.activity.push(e);
    };
    emit(sessionStart(request.label, exec.model));
    let out: RunOutcome | undefined;
    try {
      out = await runExecutor(
        {
          cwd: request.cwd,
          jobDir: dir,
          promptFile: files.prompt,
          prompt: request.prompt,
          mcpConfigFile: files.mcp,
          resumeSessionId: request.resume,
          exec,
          noBuiltinTools: request.noBuiltinTools,
          systemPrompt: request.noBuiltinTools ? MCP_SYSTEM_PROMPT : undefined,
          pluginDirs,
          onActivity,
          onEvent: emit,
        },
        env,
        signal,
      );
    } finally {
      const failed = !out || !succeeded(out);
      emit(sessionEnd(out ? { ...out, isError: failed } : { isError: true }, request.label));
      s.activity.flushNow();
    }
    if (signal.aborted) throw new RunnerStopped();
    if (usageLimited(out)) {
      out.retryAt = pauseAgent(s, out.retryAt).toISOString();
      log('warn', 'CLI hết hạn mức — agent tạm nghỉ', {
        ...jobFields(job),
        until: retryClock(out.retryAt),
        hits: s.limit?.hits,
        error: redact(firstLine(out.summary)),
      });
    } else if (succeeded(out)) s.limit = undefined;
    if (out.model && !out.modelFromConfig && !modelMatches(exec.model, out.model))
      log('warn', 'model thật khác cấu hình', { ...jobFields(job), model: out.model, configured: exec.model });
    return out;
  }

  private async projectPlugins(
    s: AgentState,
    job: Job,
    exec: ExecutorConfig,
    request: SessionRequest,
    place: ProjectWorkspace | null,
    dir: string,
  ): Promise<string[] | undefined> {
    if (request.noBuiltinTools || !adapters[exec.kind]?.caps.plugins) return undefined;
    if (!place?.repos.length || !place.workspace.projectSkills) return undefined;
    const git = this.git.withEnv(agentEnv(s.cfg, this.git, place.baseBranch));
    const built = await buildProjectPlugins(git, place, join(dir, 'plugins'));
    for (const x of built.skipped)
      log('info', 'không nạp skill dự án của repo', { ...jobFields(job), repo: x.repo, reason: x.reason });
    if (built.plugins.length)
      log('info', 'nạp skill / subagent dự án', {
        ...jobFields(job),
        skills: built.plugins.flatMap((p) => pluginNames(p, 'skills')).join(', '),
        agents: built.plugins.flatMap((p) => pluginNames(p, 'agents')).join(', '),
      });
    return built.plugins.map((p) => p.dir);
  }

  private writeJobFiles(dir: string, job: Job, prompt: string) {
    mkdirSync(dir, { recursive: true });
    const files = { prompt: join(dir, 'prompt.md'), mcp: join(dir, 'mcp.json') };
    writeFileSync(files.prompt, prompt, { mode: 0o600 });
    const profile = reportKind(job.kind) as McpProfile;
    const mcp = mcpConfig(this.config.mcpUrl, profile, codeModeFor(this.config, profile));
    writeFileSync(files.mcp, JSON.stringify(mcp, null, 2), { mode: 0o600 });
    return files;
  }

  private activityLogger(s: AgentState, job: Job, dir: string, presence: boolean) {
    return (action: string) => {
      log('info', 'agent đang làm', { ...jobFields(job), action });
      if (presence) s.presence.activity(action);
      try {
        appendFileSync(join(dir, 'activity.log'), redact(`${new Date().toTimeString().slice(0, 8)}  ${action}\n`));
      } catch {}
    };
  }

  async resumeFor(s: AgentState, job: Job, cwd: string, maxResumes?: number): Promise<string | undefined> {
    const adapter = adapters[s.cfg.executor.kind];
    if (!adapter?.caps.resume) return undefined;
    const prev = this.store.session(job.key);
    if (!prev) return this.restoreFromCloud(s, job, cwd);
    if (!prev.session_id || prev.agent !== job.agent) return undefined;
    const fresh = (reason: string) => {
      log('info', `mở phiên mới (${reason})`, jobFields(job));
      return undefined;
    };
    const gapMin = (Date.now() - Date.parse(prev.updated_at)) / 60_000;
    if (!(gapMin <= RESUME_MAX_GAP_MIN))
      return fresh(`lần chạy trước cách ${Math.round(gapMin)} phút > ${RESUME_MAX_GAP_MIN}`);
    if (maxResumes !== undefined && (prev.resumes ?? 0) >= maxResumes)
      return fresh(`đã nối ${prev.resumes} lần liên tiếp`);
    if (adapter.hasSession && !adapter.hasSession(agentEnv(s.cfg, this.git).HOME!, cwd, prev.session_id))
      return (
        (await this.restoreFromCloud(s, job, cwd)) ?? fresh('không còn transcript ở máy, cloud không có bản dùng được')
      );
    return prev.session_id;
  }

  private async restoreFromCloud(s: AgentState, job: Job, cwd: string): Promise<string | undefined> {
    if (!s.transcripts) return undefined;
    try {
      return await s.transcripts.restore(job.key, cwd);
    } catch (e) {
      log('warn', 'khôi phục transcript từ cloud lỗi — mở phiên mới', {
        job: job.id,
        agent: job.agent,
        error: errText(e),
      });
      return undefined;
    }
  }

  record(s: AgentState, job: Job, out: RunOutcome, place: SessionPlace) {
    this.store.saveSession(job.key, job.agent, out.sessionId ?? null, place.branch ?? '', place.cwd, place.resumed);
    if (!s.transcripts || !out.sessionId) return;
    this.store.markTranscript(job.key, reportKind(job.kind), out.summary?.trim() || null);
    void s.transcripts.flush().catch((e) => log('warn', 'gửi transcript lỗi', { agent: job.agent, error: errText(e) }));
  }

  finish(
    s: AgentState,
    job: Job,
    out: RunOutcome,
    extra: { note?: string; prUrl?: string; retry?: boolean } = {},
  ): boolean {
    const ok = succeeded(out);
    this.store.finish(job.id, ok ? 'done' : 'failed', {
      reason: failureReason(out) ?? (extra.note || null),
      session_id: out.sessionId ?? null,
      cost_usd: out.costUsd ?? null,
      input_tokens: out.inputTokens ?? null,
      output_tokens: out.outputTokens ?? null,
      turns: out.turns ?? null,
      pr_url: extra.prUrl ?? null,
      model: out.model ? out.model + (out.modelFromConfig ? ' (cấu hình)' : '') : null,
      model_usage: out.modelUsage ? JSON.stringify(out.modelUsage) : null,
      cache_read_tokens: out.cacheReadTokens ?? null,
      cache_write_tokens: out.cacheWriteTokens ?? null,
      executor: s.cfg.executor.kind,
      cli_ran: 1,
    });
    if (usageLimited(out) && out.retryAt && extra.retry !== false)
      this.store.retryLater(job, out.retryAt, LIMIT_RETRY_REASON);
    void s.usage.flush().catch((e) => log('warn', 'gửi mức dùng AI lỗi', { agent: job.agent, error: errText(e) }));
    void s.transcripts
      ?.flush()
      .catch((e) => log('warn', 'gửi transcript lỗi', { agent: job.agent, error: errText(e) }));
    log(ok ? 'info' : 'warn', 'xong job', {
      job: job.id,
      task: job.label,
      ok,
      model: out.model,
      pr: extra.prUrl,
      cost: out.costUsd,
      sec: out.durationSec,
    });
    return ok;
  }
}

export const firstLine = (text: string | undefined) => (text ?? '').trim().split('\n')[0]!.slice(0, 300);

function failureReason(out: RunOutcome): string | undefined {
  if (out.timedOut) return 'hết giờ';
  if (usageLimited(out)) return `hết hạn mức AI — chạy lại sau ${retryClock(out.retryAt)}`;
  if (out.isError) return `CLI báo lỗi (${out.errorKind ?? out.exitCode})`;
  if (out.exitCode !== 0) return `mã thoát ${out.exitCode}`;
  return undefined;
}
