import { rmSync } from 'node:fs';
import { join } from 'node:path';
import { type AgentConfig, agentWorkspaces, type ProjectWorkspace, type RunnerConfig, workspaceFor } from './config';
import type { AgentState } from './core/agent';
import { agentEnv, agentHome } from './core/env';
import { Cleaner, type CleanupReport, formatBytes } from './core/cleanup';
import { LIMIT_HOLD_REASON, LIMIT_REASONS, LIMIT_RETRY_REASON, limitedUntil } from './core/limit';
import { jobDir, workDir } from './core/paths';
import { RunnerStopped, Sessions } from './core/session';
import { type DoctorContext, type DoctorOptions, diagnoseAgent, gitUnavailable } from './doctor/agent';
import { type DoctorProgress, type Finding, findingLogLevel, formatFinding } from './doctor/finding';
import { adapters } from './executor/run';
import { ActivitySender } from './hub/activity';
import { OfficeHubClient } from './hub/client';
import type { MeetingState } from './hub/types';
import { PresenceReporter } from './hub/presence';
import { TranscriptReporter } from './hub/transcript';
import { sourceHost, USAGE_RETRY_MS, UsageReporter } from './hub/usage';
import { createJobHandlers, type JobHandler, type JobHandlers } from './jobs';
import { errText, log, registerSecret } from './log';
import {
  ADMIT_RETRY_SEC,
  CLEANUP_INTERVAL_MIN,
  MEETING_HOLD_SEC,
  SCHEDULE_POLL_MS,
  STARTUP_CATCHUP_MAX,
  STARTUP_RECENT_JOB_MIN,
  TELEGRAM_RETRY_SEC,
  FOLLOW_COMMIT_POLL_SEC,
  FOLLOW_COMMIT_WAIT_SEC,
} from './policy';
import { currentKind, type Job, type JobKind, type Store, taskIdOf } from './store';
import { TelegramClient, type TgMessage } from './telegram';
import { type Check, type CleanupWake, parseWake, pickStartupTasks, type Wake } from './validator';
import { Git } from './workspace';

export { RunnerStopped } from './core/session';

const STARTUP_PHASES = 6;

export interface SyncResult {
  open: number;
  queued: number;
  active: number;
  notQueued: number;
  recent: number;
  awaitingHuman: number;
  blocked: number;
  inactive: number;
  noWorkspace: number;
  invalid: number;
  overLimit: number;
}

export class Runner {
  readonly agents = new Map<string, AgentState>();
  private readonly abort = new AbortController();
  private readonly running = new Map<number, AbortController>();
  private readonly stopRequested = new Set<number>();
  paused = false;
  startedAt?: string;
  private usageTimer?: ReturnType<typeof setInterval>;
  private cleanupTimer?: ReturnType<typeof setInterval>;
  private cleaning = false;
  private readonly cleanupAfterJob = new Set<string>();
  private readonly admitRetries = new Set<ReturnType<typeof setTimeout>>();
  admitRetryMs = ADMIT_RETRY_SEC.map((sec) => sec * 1000);
  followCommitWait = { pollMs: FOLLOW_COMMIT_POLL_SEC * 1000, maxMs: FOLLOW_COMMIT_WAIT_SEC * 1000 };
  readonly git: Git;
  private readonly handlers: JobHandlers;

  constructor(
    readonly config: RunnerConfig,
    readonly store: Store,
  ) {
    this.git = new Git(config.gitBin);
    this.handlers = createJobHandlers({
      config,
      store,
      sessions: new Sessions(config, store, this.git),
      gitFor: (agent, place) => this.gitFor(agent, place),
      commitWait: () => this.followCommitWait,
      accept: (s, wake) => this.accept(s, wake),
    });
    const source = { host: sourceHost(), dbId: store.dbId() };
    for (const a of config.agents) {
      registerSecret(a.token);
      registerSecret(a.telegramToken);
      this.agents.set(a.employeeCode, {
        cfg: a,
        hub: new OfficeHubClient(config.mcpUrl, a.token),
        tg: new TelegramClient(config.telegramApiUrl, a.telegramToken),
        enabled: false,
        presence: new PresenceReporter(config.mcpUrl, a.token, a.employeeCode),
        activity: new ActivitySender(config.mcpUrl, a.token, a.employeeCode, config.activityStream),
        usage: new UsageReporter(config.mcpUrl, a.token, a.employeeCode, store, {
          ...source,
          executor: a.executor.kind,
        }),
        transcripts: this.transcriptsOf(a),
      });
    }
  }

  private transcriptsOf(a: AgentConfig): TranscriptReporter | undefined {
    const locate = adapters[a.executor.kind].transcriptFile;
    if (!locate) return undefined;
    const home = agentHome(a);
    return new TranscriptReporter(this.config.mcpUrl, a.token, a.employeeCode, this.store, (cwd, sessionId) =>
      locate(home, cwd, sessionId),
    );
  }

  async checkAgents(o: { only?: string } & Partial<DoctorOptions> = {}): Promise<Finding[]> {
    const progress = o.progress;
    const options: DoctorOptions = { telegram: o.telegram ?? true, modelCheck: o.modelCheck ?? true, progress };
    const findings: Finding[] = [];
    let gitError: string | undefined;
    progress?.step(`kiểm tra git của runner (${this.config.gitBin} --version)`);
    try {
      const ok: Finding = { level: 'ok', text: `git: ${await this.git.version()} (${this.config.gitBin})` };
      findings.push(ok);
      progress?.finding(ok);
    } catch (e) {
      gitError = errText(e);
    }
    const targets = [...this.agents.values()].filter((s) => !o.only || s.cfg.employeeCode === o.only);
    for (const [i, s] of targets.entries()) {
      const { employeeCode: code, executor } = s.cfg;
      const places = agentWorkspaces(s.cfg);
      const modes = [...new Set(places.map((w) => w.workspace.mode))].join(' + ');
      const projects = s.cfg.projects.length ? `, ${s.cfg.projects.length} dự án gắn repo` : '';
      progress?.step(
        `kiểm tra agent ${i + 1}/${targets.length} (workspace ${modes}${projects}, CLI ${executor.kind})`,
        code,
      );
      const needsGit = places.some((w) => w.workspace.mode !== 'none');
      let d: Awaited<ReturnType<typeof diagnoseAgent>>;
      if (gitError && needsGit) {
        d = gitUnavailable(code, gitError);
        for (const f of d.findings) progress?.finding(f);
      } else d = await diagnoseAgent(this.doctorContext(s), options);
      findings.push(...d.findings);
      s.employeeId = d.employeeId ?? s.employeeId;
      s.employeeName = d.employeeName ?? s.employeeName;
      s.model = d.model ?? s.model;
      s.enabled = !d.problem;
      s.problem = d.problem;
    }
    return findings;
  }

  private doctorContext(s: AgentState): DoctorContext {
    return {
      config: this.config,
      agent: s.cfg,
      env: this.envFor(s.cfg),
      git: this.gitFor(s.cfg),
      hub: s.hub,
      tg: s.tg,
    };
  }

  envFor(a: AgentConfig, place?: ProjectWorkspace): Record<string, string> {
    return agentEnv(a, this.git, place?.baseBranch);
  }

  gitFor(a: AgentConfig, place?: ProjectWorkspace) {
    return this.git.withEnv(this.envFor(a, place));
  }

  workDir(agent: string, name: string) {
    return workDir(this.config.dataDir, agent, name);
  }

  async listen(s: AgentState) {
    const bot = s.cfg.telegramBot;
    while (!this.abort.signal.aborted) {
      try {
        const updates = await s.tg.getUpdates(this.store.offset(bot));
        for (const u of updates) {
          this.store.setOffset(bot, u.update_id + 1);
          if (u.message) await this.onMessage(s, u.message);
        }
      } catch (e) {
        if (this.abort.signal.aborted) return;
        const wait = ((e as { retryAfter?: number }).retryAfter ?? TELEGRAM_RETRY_SEC) * 1000;
        log('warn', 'getUpdates lỗi', { agent: s.cfg.employeeCode, error: errText(e), retryMs: wait });
        await Bun.sleep(wait);
      }
    }
  }

  async onMessage(s: AgentState, msg: TgMessage): Promise<number | null> {
    const wake = parseWake(msg, { groupChatId: this.config.groupChatId, employeeCode: s.cfg.employeeCode });
    if (!wake.ok) {
      log('info', 'bỏ qua tin Telegram', { agent: s.cfg.employeeCode, reason: wake.reason });
      return null;
    }
    if (wake.value.kind === 'cleanup') {
      await this.cleanupClosedTask(s, wake.value);
      return null;
    }
    return this.accept(s, wake.value);
  }

  async cleanupClosedTask(s: AgentState, wake: Pick<CleanupWake, 'task_id' | 'task_code'>): Promise<void> {
    if (!this.config.cleanup.enabled) return;
    const fields = { agent: s.cfg.employeeCode, task: wake.task_code };
    try {
      const r = await new Cleaner(this.config, this.store, this.git, this.agents).closeTask(s, wake.task_id);
      if (r.skipped) log('info', 'việc sang Xong — không dọn', { ...fields, reason: r.skipped });
      if (r.waiting) {
        this.cleanupAfterJob.add(`${s.cfg.employeeCode}\n${wake.task_id}`);
        log('info', 'việc sang Xong — còn job của việc, dọn khi job xong', fields);
      }
    } catch (e) {
      log('warn', 'dọn việc đã Xong lỗi', { ...fields, error: errText(e) });
    }
  }

  async accept(s: AgentState, wake: Wake, o: { retry?: boolean; attempt?: number } = {}): Promise<number | null> {
    const handler = this.handlerOf(wake.kind);
    const agent = s.cfg.employeeCode;
    const label = handler.label(wake);
    const fields = { agent, task: label };
    if (!s.enabled || !s.employeeId) {
      log('warn', 'agent đang tắt — bỏ qua', { ...fields, problem: s.problem });
      return null;
    }
    try {
      const admission = await handler.admit(s, wake);
      if (!admission.ok) {
        if (admission.warning) log('warn', admission.warning, { ...fields, reason: admission.reason });
        else log('info', handler.text.skipped, { ...fields, reason: admission.reason });
        return null;
      }
    } catch (e) {
      const attempt = o.attempt ?? 0;
      const delay = o.retry === false || this.abort.signal.aborted ? undefined : this.admitRetryMs[attempt];
      if (delay === undefined) {
        log('warn', handler.text.checkFailed, { ...fields, error: errText(e), attempts: attempt + 1 });
        return null;
      }
      log('warn', `${handler.text.checkFailed} — thử lại sau ${Math.round(delay / 1000)} giây`, {
        ...fields,
        error: errText(e),
        attempt: attempt + 1,
      });
      const timer = setTimeout(() => {
        this.admitRetries.delete(timer);
        if (this.abort.signal.aborted) return;
        void this.accept(s, wake, { attempt: attempt + 1 }).catch((err) =>
          log('warn', 'thử lại nhận tin lỗi', { ...fields, error: errText(err) }),
        );
      }, delay);
      timer.unref?.();
      this.admitRetries.add(timer);
      return null;
    }
    const id = this.store.enqueue(agent, handler.key(wake, agent), label, handler.projectId(wake), handler.kind);
    log('info', id ? handler.text.queued : handler.text.merged, { ...fields, job: id });
    return id;
  }

  async catchUp(s: AgentState): Promise<number | null> {
    const r = await this.syncTasks(s, 'bắt bù lúc khởi động');
    return r.ok ? r.value.queued : null;
  }

  async syncTasks(s: AgentState, label: string): Promise<Check<SyncResult>> {
    const agent = s.cfg.employeeCode;
    let list: unknown;
    log('info', `${label}: đang hỏi OfficeHub việc đang giao (list_my_tasks)`, { agent });
    try {
      list = await s.hub.myTasks();
    } catch (e) {
      log('warn', `${label}: không hỏi được việc của agent`, { agent, error: errText(e) });
      return { ok: false, reason: `không hỏi được OfficeHub: ${errText(e)}` };
    }
    const picked = pickStartupTasks(list, (projectId) => !!workspaceFor(s.cfg, projectId));
    if (!picked.ok) {
      log('warn', `${label}: bỏ qua`, { agent, reason: picked.reason });
      return picked;
    }
    const { tasks, total, awaitingHuman, blocked, inactive, noWorkspace, invalid } = picked.value;
    const recentSince = new Date(Date.now() - STARTUP_RECENT_JOB_MIN * 60_000).toISOString();
    let queued = 0;
    let recent = 0;
    let notQueued = 0;
    const idle = tasks.filter((t) => !this.store.hasActiveJob(t.id));
    const batch = idle.slice(0, STARTUP_CATCHUP_MAX);
    for (const t of batch) {
      if (this.abort.signal.aborted) break;
      if (this.store.finishedSince(t.id, recentSince)) {
        recent++;
        continue;
      }
      const wake: Wake = {
        kind: 'task',
        employee_code: agent,
        project_id: t.projectId,
        task_id: t.id,
        task_code: t.code,
      };
      if (await this.accept(s, wake)) queued++;
      else notQueued++;
    }
    const result: SyncResult = {
      open: total,
      queued,
      active: tasks.length - idle.length,
      notQueued,
      recent,
      awaitingHuman,
      blocked,
      inactive,
      noWorkspace,
      invalid,
      overLimit: idle.length - batch.length,
    };
    log('info', label, { agent, ...result });
    return { ok: true, value: result };
  }

  private handlerOf(kind: JobKind): JobHandler {
    return this.handlers[currentKind(kind)] as unknown as JobHandler;
  }

  async schedule() {
    while (!this.abort.signal.aborted) {
      const enabled = [...this.agents.values()].filter((a) => a.enabled).map((a) => a.cfg.employeeCode);
      const job = this.paused ? null : this.store.claimNext(this.config.maxParallel, enabled);
      if (job) void this.process(job);
      else await Bun.sleep(SCHEDULE_POLL_MS);
    }
  }

  async runNow(s: AgentState, wake: Wake): Promise<{ job?: Job; problem?: string }> {
    const agent = s.cfg.employeeCode;
    if (!(await this.accept(s, wake, { retry: false }))) return { problem: 'Việc không chạy được (xem log ở trên)' };
    const job = this.store.claimNext(1, [agent]);
    if (!job) return { problem: 'Agent đang có job khác chạy' };
    await this.process(job);
    await s.activity.drain();
    await s.usage.flush();
    await s.transcripts?.flush();
    return { job: this.store.getJob(job.id)! };
  }

  async process(job: Job): Promise<void> {
    const s = this.agents.get(job.agent)!;
    const handler = this.handlerOf(job.kind);
    const fields = { job: job.id, agent: job.agent, task: job.label };
    const ctl = new AbortController();
    this.running.set(job.id, ctl);
    try {
      if (!handler.runsDuringMeeting && (this.heldByLimit(s, job) || (await this.heldByMeeting(s, job)))) return;
      log('info', 'bắt đầu job', fields);
      await handler.run(s, job, ctl.signal);
    } catch (e) {
      if (this.store.closed) {
        log('warn', 'phiên dừng sau khi runner đã đóng DB — tiến trình mới chạy lại job', fields);
        return;
      }
      if (e instanceof RunnerStopped && this.stopRequested.has(job.id)) {
        this.store.finish(job.id, 'skipped', { reason: 'dừng từ giao diện web' });
        log('warn', 'job bị dừng từ giao diện web', fields);
        return;
      }
      if (e instanceof RunnerStopped) {
        this.store.requeue(job.id, 'runner dừng giữa phiên');
        log('warn', 'runner dừng giữa phiên — job về hàng đợi', fields);
        return;
      }
      if (this.store.getJob(job.id)?.status === 'running') this.store.finish(job.id, 'failed', { reason: errText(e) });
      log('error', 'job lỗi', { job: job.id, task: job.label, error: errText(e) });
    } finally {
      this.running.delete(job.id);
      this.stopRequested.delete(job.id);
      if (!this.store.closed) this.cleanAfterJob(s, job);
    }
  }

  private cleanAfterJob(s: AgentState, job: Job) {
    const dir = jobDir(this.config.dataDir, job.id);
    for (const f of ['prompt.md', 'mcp.json', 'plugins']) rmSync(join(dir, f), { recursive: true, force: true });
    const taskId = taskIdOf(job);
    if (taskId && this.cleanupAfterJob.delete(`${job.agent}\n${taskId}`))
      void this.cleanupClosedTask(s, { task_id: taskId, task_code: job.label });
  }

  private heldByLimit(s: AgentState, job: Job): boolean {
    const until = limitedUntil(s);
    if (!until) return false;
    const reason = job.reason === LIMIT_RETRY_REASON ? LIMIT_RETRY_REASON : LIMIT_HOLD_REASON;
    if (job.reason !== reason) log('info', 'hoãn job', { job: job.id, agent: job.agent, task: job.label, reason });
    this.store.hold(job.id, new Date(until).toISOString(), reason);
    return true;
  }

  liftLimit(s: AgentState): number {
    s.limit = undefined;
    const released = this.store.release(s.cfg.employeeCode, LIMIT_REASONS);
    log('info', 'bỏ tạm nghỉ hết hạn mức — job chờ chạy lại ngay', { agent: s.cfg.employeeCode, released });
    return released;
  }

  private async heldByMeeting(s: AgentState, job: Job): Promise<boolean> {
    let meeting: MeetingState | undefined;
    try {
      meeting = await s.hub.myMeeting();
    } catch {
      return false;
    }
    if (!meeting?.inMeeting) return false;
    const reason = 'agent đang họp — chờ hết cuộc họp';
    if (job.reason !== reason) log('info', 'hoãn job', { job: job.id, agent: job.agent, task: job.label, reason });
    this.store.hold(job.id, new Date(Date.now() + MEETING_HOLD_SEC * 1000).toISOString(), reason);
    return true;
  }

  async start(o: { modelCheck?: boolean; catchUp?: boolean } = {}) {
    const modelCheck = o.modelCheck ?? true;
    const phase = (n: number, text: string, fields: Record<string, unknown> = {}) =>
      log('info', `khởi động ${n}/${STARTUP_PHASES}: ${text}`, fields);

    phase(1, 'đưa lại job chạy dở vào hàng đợi', { dataDir: this.config.dataDir });
    const recovered = this.store.recoverRunning();
    if (recovered) log('warn', 'đưa lại job đang chạy dở vào hàng đợi', { count: recovered });

    phase(2, `kiểm tra git + ${this.agents.size} agent`, { modelCheck });
    const progress: DoctorProgress = {
      step: (text, agent) => log('info', `→ ${text}`, { agent }),
      finding: (f) => log(findingLogLevel(f), formatFinding(f)),
    };
    await this.checkAgents({ modelCheck, progress });
    const all = [...this.agents.values()];
    const enabled = all.filter((a) => a.enabled);
    const disabled = all.filter((a) => !a.enabled).map((a) => a.cfg.employeeCode);
    if (enabled.length === 0) throw new Error('Không agent nào chạy được — xem các dòng ✘ ở trên (chạy `doctor`)');

    phase(3, `bật ${enabled.length} agent: báo trạng thái văn phòng 3D + nghe Telegram`, {
      disabled: disabled.length ? disabled.join(', ') : undefined,
    });
    for (const s of enabled) {
      s.presence.start();
      void this.listen(s);
      log('info', '→ đang nghe Telegram (getUpdates)', { agent: s.cfg.employeeCode, bot: s.cfg.telegramBot });
    }

    const catchUp = this.config.startupCatchup && o.catchUp !== false;
    if (catchUp) {
      phase(4, 'bắt bù việc đang giao chưa có tin đánh thức (chạy nền)');
      for (const s of enabled)
        void this.catchUp(s).catch((e) =>
          log('warn', 'bắt bù lúc khởi động lỗi', { agent: s.cfg.employeeCode, error: errText(e) }),
        );
    } else {
      const why = o.catchUp === false ? '--no-catchup' : 'runner.startup_catchup: false';
      phase(4, `bỏ qua bắt bù việc đang giao (${why})`);
    }

    phase(5, 'gửi mức dùng AI + transcript còn tồn từ lần chạy trước (chạy nền)');
    const flushPending = () => {
      for (const s of this.agents.values()) {
        void s.usage.flush().catch(() => undefined);
        void s.transcripts?.flush().catch(() => undefined);
      }
    };
    flushPending();
    this.usageTimer = setInterval(flushPending, USAGE_RETRY_MS);
    if (this.config.cleanup.enabled) {
      void this.cleanupInBackground();
      this.cleanupTimer = setInterval(() => void this.cleanupInBackground(), CLEANUP_INTERVAL_MIN * 60_000);
    }

    this.startedAt = new Date().toISOString();
    phase(6, 'sẵn sàng — chờ tin đánh thức và chạy hàng đợi', {
      agents: enabled.map((a) => a.cfg.employeeCode).join(', '),
      maxParallel: this.config.maxParallel,
    });
    await this.schedule();
  }

  cleanup(o: { dryRun?: boolean; agent?: string } = {}): Promise<CleanupReport> {
    return new Cleaner(this.config, this.store, this.git, this.agents).run(o);
  }

  private async cleanupInBackground() {
    if (this.cleaning) return;
    this.cleaning = true;
    try {
      const r = await this.cleanup();
      const cleaned = r.items.filter((i) => !i.kept).length;
      if (cleaned || r.logDirs)
        log('info', 'dọn dẹp xong', {
          sessions: cleaned,
          kept: r.items.length - cleaned,
          logs: r.logDirs,
          freed: formatBytes(r.bytes),
        });
    } catch (e) {
      log('warn', 'dọn dẹp lỗi', { error: errText(e) });
    } finally {
      this.cleaning = false;
    }
  }

  get runningCount(): number {
    return this.running.size;
  }

  stopJob(id: number): boolean {
    const ctl = this.running.get(id);
    if (!ctl) return false;
    this.stopRequested.add(id);
    ctl.abort();
    return true;
  }

  stop() {
    this.abort.abort();
    clearInterval(this.usageTimer);
    clearInterval(this.cleanupTimer);
    for (const t of this.admitRetries) clearTimeout(t);
    this.admitRetries.clear();
    for (const s of this.agents.values()) {
      s.presence.stop();
      s.activity.stop();
    }
    for (const c of this.running.values()) c.abort();
  }
}
