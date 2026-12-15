import { rmSync } from 'node:fs';
import { join } from 'node:path';
import { type AgentConfig, agentWorkspaces, type ProjectWorkspace, type RunnerConfig, workspaceFor } from './config';
import type { AgentState } from './core/agent';
import { agentEnv, agentHome } from './core/env';
import { Cleaner, type CleanupReport, formatBytes } from './core/cleanup';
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

/** Số giai đoạn `start` in ra log (`khởi động n/6`). */
const STARTUP_PHASES = 6;

/** Kết quả một lần đồng bộ việc đang giao của một agent ({@link Runner.syncTasks}) — số việc theo từng nhóm. */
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

/**
 * Bộ điều phối: Listener (Telegram) → nhận tin (validator + handler của loại job hỏi lại OfficeHub) → Store (hàng đợi + khoá job) →
 * Scheduler → handler chạy job (workspace → phiên CLI → đẩy sản phẩm + bình luận). Lớp này chỉ nối dây: mỗi loại job ở `jobs/`,
 * mỗi mode workspace ở `workspace/`, vòng đời phiên CLI ở `core/session.ts`, kiểm tra agent ở `doctor/`.
 */
export class Runner {
  readonly agents = new Map<string, AgentState>();
  private readonly abort = new AbortController();
  private readonly running = new Map<number, AbortController>();
  /** Job người dùng bấm "Dừng" trên giao diện web (TEST-296): phiên bị huỷ → job kết thúc `skipped`, không về hàng đợi. */
  private readonly stopRequested = new Set<number>();
  /** Tạm dừng nhận job mới (giao diện web): phiên đang chạy làm nốt, hàng đợi giữ nguyên. */
  paused = false;
  /** Lúc `start` xong khởi động (đang nhận việc); chưa có = runner chưa chạy (lệnh `ui`, `doctor`…). */
  startedAt?: string;
  private usageTimer?: ReturnType<typeof setInterval>;
  private cleanupTimer?: ReturnType<typeof setInterval>;
  /** Lượt dọn đang chạy — nhịp tới khi lượt trước chưa xong thì bỏ. */
  private cleaning = false;
  /** Việc đã sang Xong nhưng lúc nhận tin còn job của khoá đó (`<mã NV>\n<id việc>`) → dọn khi job xong (TEST-247). */
  private readonly cleanupAfterJob = new Set<string>();
  /** Lần thử lại hỏi OfficeHub đang chờ ({@link accept}) — `stop()` huỷ hết. */
  private readonly admitRetries = new Set<ReturnType<typeof setTimeout>>();
  /** Nhịp thử lại khi không hỏi lại được OfficeHub (ms); test đặt ngắn hơn. */
  admitRetryMs = ADMIT_RETRY_SEC.map((sec) => sec * 1000);
  /** Bước theo dõi chờ commit của người làm có trên origin (TEST-225): nhịp fetch lại + trần chờ (ms); test đặt ngắn hơn. */
  followCommitWait = { pollMs: FOLLOW_COMMIT_POLL_SEC * 1000, maxMs: FOLLOW_COMMIT_WAIT_SEC * 1000 };
  /** Git của runner (env của runner); thao tác cho agent dùng `gitFor(agent)` (HOME / PATH của agent). */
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

  /** Bộ gửi transcript lên cloud — chỉ khi adapter của CLI biết transcript nằm ở đâu. */
  private transcriptsOf(a: AgentConfig): TranscriptReporter | undefined {
    const locate = adapters[a.executor.kind].transcriptFile;
    if (!locate) return undefined;
    const home = agentHome(a);
    return new TranscriptReporter(this.config.mcpUrl, a.token, a.employeeCode, this.store, (cwd, sessionId) =>
      locate(home, cwd, sessionId),
    );
  }

  // ---------------- Kiểm tra agent ----------------

  /**
   * Kiểm tra từng agent (lệnh `doctor`, lúc khởi động, lệnh `run`) rồi bật / tắt agent theo kết quả: agent lỗi bị tắt riêng, các agent khác
   * vẫn chạy. Các bước kiểm tra nằm ở `doctor/agent.ts`. Git của runner không chạy được (TEST-46) → mọi agent có repo tắt.
   */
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

  /** Biến môi trường cho tiến trình con của agent (xem {@link agentEnv}); `place` = nơi làm của dự án đang chạy → nhánh gốc cho hook. */
  envFor(a: AgentConfig, place?: ProjectWorkspace): Record<string, string> {
    return agentEnv(a, this.git, place?.baseBranch);
  }

  /** Git với HOME / PATH của agent (credential helper, SSH key, user.name của HOME đó). */
  gitFor(a: AgentConfig, place?: ProjectWorkspace) {
    return this.git.withEnv(this.envFor(a, place));
  }

  /** Thư mục chạy của phiên không có repo (mode none, chat, họp) — xem {@link workDir}. */
  workDir(agent: string, name: string) {
    return workDir(this.config.dataDir, agent, name);
  }

  // ---------------- Listener + nhận tin ----------------

  /** Long polling getUpdates cho bot của từng agent; offset lưu SQLite → khởi động lại không xử lý lại tin cũ. */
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

  /** Một tin trong nhóm Telegram: không phải tin đánh thức hợp lệ của agent này → bỏ qua (chỉ log); hợp lệ → {@link accept}. */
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

  /**
   * Tin `task_closed` (TEST-247): việc vừa sang Xong → dọn ngay worktree / transcript của việc ({@link Cleaner.closeTask}); còn job của việc
   * đang chờ / chạy → dọn khi job đó xong. `runner.cleanup.enabled: false` → bỏ qua. Lỗi chỉ ghi log.
   */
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

  /**
   * Nhận một tin đánh thức: handler của loại job hỏi lại OfficeHub bằng token của agent (lớp bảo vệ thật) rồi xếp hàng.
   * Trả id job; null = bỏ qua, hoặc khoá đã có job đang chờ / chạy (job đang chạy được đánh dấu chạy thêm một lượt).
   * Không hỏi được OfficeHub (mạng / máy chủ đang deploy) → thử lại nền theo {@link admitRetryMs} (trả null ngay); `retry: false` (lệnh `run`)
   * thì bỏ luôn.
   */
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
      timer.unref?.(); // không giữ tiến trình sống chỉ vì lần thử lại (listener / scheduler đã giữ)
      this.admitRetries.add(timer);
      return null;
    }
    const id = this.store.enqueue(agent, handler.key(wake, agent), label, handler.projectId(wake), handler.kind);
    log('info', id ? handler.text.queued : handler.text.merged, { ...fields, job: id });
    return id;
  }

  /**
   * Bắt bù lúc khởi động (TEST-158): hỏi OfficeHub các việc đang giao cho agent rồi xếp hàng những việc cần làm ngay, không chờ tin đánh thức
   * (việc giao trước khi runner chạy, runner tắt quá lâu, tin Telegram gửi lỗi). Lọc bằng {@link pickStartupTasks} — bỏ việc bot đã báo đang
   * chờ người; mỗi việc còn lại đi qua {@link accept} như một tin đánh thức (hỏi lại `get_task`, khoá theo id việc → trùng job dở / tin
   * Telegram tồn thì gộp). Tối đa {@link STARTUP_CATCHUP_MAX} việc; việc có job vừa kết thúc trong {@link STARTUP_RECENT_JOB_MIN} phút thì bỏ.
   * @returns số việc đã xếp hàng; null = không bắt bù được (không hỏi được OfficeHub / bản cũ) — chỉ log, runner vẫn chạy.
   */
  async catchUp(s: AgentState): Promise<number | null> {
    const r = await this.syncTasks(s, 'bắt bù lúc khởi động');
    return r.ok ? r.value.queued : null;
  }

  /**
   * Lõi của {@link catchUp}, cũng là nút "Đồng bộ việc" trên giao diện web (gọi được lúc runner đang chạy). Việc đã có job chờ / chạy bị bỏ
   * TRƯỚC khi qua {@link accept}: `enqueue` trên khoá đang chạy sẽ đánh dấu `rerun`, mỗi lần đồng bộ lại tốn thêm một lượt phiên.
   * @param label đầu dòng log.
   */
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
    // TEST-200: việc của dự án chưa gắn repo trên máy này không vào hàng đợi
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
      // đã có job chờ / chạy cho việc đó
      active: tasks.length - idle.length,
      // get_task không cho chạy / chưa hỏi được (lý do ở dòng log ngay trên)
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

  /** Handler của một loại job. Registry định kiểu theo từng loại; ở đây chỉ cần giao diện chung. */
  private handlerOf(kind: JobKind): JobHandler {
    return this.handlers[currentKind(kind)] as unknown as JobHandler;
  }

  // ---------------- Scheduler ----------------

  /** Lấy job kế nếu còn slot (tổng ≤ max_parallel, mỗi agent 1); không có thì chờ {@link SCHEDULE_POLL_MS}. */
  async schedule() {
    while (!this.abort.signal.aborted) {
      const enabled = [...this.agents.values()].filter((a) => a.enabled).map((a) => a.cfg.employeeCode);
      const job = this.paused ? null : this.store.claimNext(this.config.maxParallel, enabled);
      if (job) void this.process(job);
      else await Bun.sleep(SCHEDULE_POLL_MS);
    }
  }

  /**
   * Nhận rồi chạy NGAY một tin đánh thức, chờ xong cả các bộ gửi nền (lệnh `run`: chạy một lần rồi thoát). Vẫn hỏi lại OfficeHub như tin từ
   * Telegram. Không chạy được → `problem`; chạy được → `job` đã ghi kết quả.
   */
  async runNow(s: AgentState, wake: Wake): Promise<{ job?: Job; problem?: string }> {
    const agent = s.cfg.employeeCode;
    if (!(await this.accept(s, wake, { retry: false }))) return { problem: 'Việc không chạy được (xem log ở trên)' };
    const job = this.store.claimNext(1, [agent]);
    if (!job) return { problem: 'Agent đang có job khác chạy' };
    await this.process(job);
    // Job đã ghi xong; tiến trình sắp thoát nên chờ các bộ gửi nền: sự kiện "kết thúc phiên" (tối đa 3 giây), mức dùng AI, transcript.
    // Gửi lỗi → phần đó còn trong hàng chờ, `start` / `usage push` gửi sau.
    await s.activity.drain();
    await s.usage.flush();
    await s.transcripts?.flush();
    return { job: this.store.getJob(job.id)! };
  }

  /** Chạy một job đã lấy khỏi hàng đợi bằng handler của loại job; lỗi ghi `failed`, runner dừng giữa phiên thì job về hàng đợi. */
  async process(job: Job): Promise<void> {
    const s = this.agents.get(job.agent)!;
    const handler = this.handlerOf(job.kind);
    const fields = { job: job.id, agent: job.agent, task: job.label };
    const ctl = new AbortController();
    this.running.set(job.id, ctl);
    try {
      // Agent đang họp → việc / chat chờ (kiểm tra trước khi ghi log bắt đầu: job hoãn được hỏi lại mỗi 30 giây).
      if (!handler.runsDuringMeeting && (await this.heldByMeeting(s, job))) return;
      log('info', 'bắt đầu job', fields);
      await handler.run(s, job, ctl.signal);
    } catch (e) {
      // Khởi động lại đã đóng DB trước khi phiên kịp dừng: tiến trình mới tự đưa job về hàng đợi (`recoverRunning`)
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
      // Lỗi sau khi đã ghi kết quả phiên (vd xếp lượt chat kế) → giữ kết quả + chi phí đã ghi, chỉ log
      if (this.store.getJob(job.id)?.status === 'running') this.store.finish(job.id, 'failed', { reason: errText(e) });
      log('error', 'job lỗi', { job: job.id, task: job.label, error: errText(e) });
    } finally {
      this.running.delete(job.id);
      this.stopRequested.delete(job.id);
      // DB đã đóng → thư mục job giờ là của tiến trình mới, không dọn
      if (!this.store.closed) this.cleanAfterJob(s, job);
    }
  }

  /** Dọn file tạm của job vừa chạy xong + dữ liệu việc đã sang Xong trong lúc chạy. */
  private cleanAfterJob(s: AgentState, job: Job) {
    // prompt + cấu hình MCP + plugin skill dự án (TEST-288) chỉ sống trong lúc chạy; giữ output.log / activity.log để tra lỗi
    const dir = jobDir(this.config.dataDir, job.id);
    for (const f of ['prompt.md', 'mcp.json', 'plugins']) rmSync(join(dir, f), { recursive: true, force: true });
    // Việc đã sang Xong trong lúc job chạy (TEST-247) → dọn ngay sau job (ở nền)
    const taskId = taskIdOf(job);
    if (taskId && this.cleanupAfterJob.delete(`${job.agent}\n${taskId}`))
      void this.cleanupClosedTask(s, { task_id: taskId, task_code: job.label });
  }

  /**
   * Agent đang dự cuộc họp agent → job việc / chat chưa chạy (mỗi agent một phiên; lượt nói có thể tới bất cứ lúc nào): hoãn
   * {@link MEETING_HOLD_SEC} giây rồi kiểm tra lại. Không hỏi được (tài khoản không phải bot, OfficeHub bản cũ) → coi như không họp.
   */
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

  // ---------------- Vòng đời ----------------

  /**
   * Khởi động dịch vụ. Mỗi giai đoạn log một dòng `khởi động n/6: …` TRƯỚC khi làm (TEST-159) — nhìn log biết runner đang ở bước nào, kẹt ở đâu;
   * bước kiểm tra agent in thêm từng bước con + từng kết quả ngay khi có.
   * @param o `catchUp: false` (cờ `--no-catchup`) hoặc `runner.startup_catchup: false` → không bắt bù việc lúc khởi động.
   */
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

    // Việc đang giao mà chưa có tin đánh thức (TEST-158) — chạy nền, không chặn listener / scheduler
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

    // Mức dùng AI (TEST-135) + transcript (TEST-144): gửi phần còn tồn từ lần chạy trước, rồi gửi lại theo nhịp (máy chủ tạm lỗi / chưa có bản mới)
    phase(5, 'gửi mức dùng AI + transcript còn tồn từ lần chạy trước (chạy nền)');
    const flushPending = () => {
      for (const s of this.agents.values()) {
        void s.usage.flush().catch(() => undefined);
        void s.transcripts?.flush().catch(() => undefined);
      }
    };
    flushPending();
    this.usageTimer = setInterval(flushPending, USAGE_RETRY_MS);
    // Dọn dữ liệu việc đã xong khỏi máy (TEST-247): ngay lúc khởi động rồi theo nhịp, ở nền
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

  /**
   * Dọn worktree / transcript / thư mục chạy của việc đã xong + log job cũ (TEST-247, `core/cleanup.ts`). Lệnh `cleanup` và nhịp nền của
   * `start` gọi; `dryRun` chỉ liệt kê.
   */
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

  /** Số job đang chạy trong tiến trình này. */
  get runningCount(): number {
    return this.running.size;
  }

  /**
   * Dừng một job đang chạy (giao diện web, TEST-296): huỷ phiên CLI (SIGTERM rồi SIGKILL cả nhóm tiến trình), job kết thúc `skipped`.
   * Việc còn giao cho agent thì tin đánh thức / bắt bù sau chạy lại. Job không chạy trong tiến trình này → false.
   */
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
