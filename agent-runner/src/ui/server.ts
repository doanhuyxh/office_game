import { statSync } from 'node:fs';
import { hostname } from 'node:os';
import type { RunnerConfig } from '../config';
import { formatBytes } from '../core/cleanup';
import { type LiveItem, live } from '../core/live';
import type { DoctorProgress, Finding } from '../doctor/finding';
import { errText, log } from '../log';
import { Runner } from '../runner';
import type { JobStatus, Store } from '../store';
import {
  type AgentInput,
  agentsOf,
  agentView,
  deleteAgent,
  deleteProject,
  EditError,
  type ProjectInput,
  patchRunner,
  type RunnerView,
  readRaw,
  runnerView,
  saveRaw,
  upsertAgent,
  upsertProject,
  validate,
} from './config-file';
import pageHtml from './page.html' with { type: 'text' };
import { agentCards, costs, groupFindings, jobLog, jobView, recentFeed, vnDayStart } from './views';

/**
 * Giao diện web cục bộ của runner (TEST-296): một trang HTML + API JSON, chỉ nghe 127.0.0.1.
 * - `live` (`start --ui`): runner đang chạy — thêm tạm dừng, dừng / huỷ job, chạy ngay, dòng sự kiện trực tiếp.
 * - `config` (lệnh `ui`): runner tắt — xem / sửa cấu hình, doctor, lịch sử job, chi phí, dọn dẹp.
 *
 * Bảo vệ (máy có thể có trình duyệt mở trang lạ): `Host` phải là 127.0.0.1 / localhost đúng cổng (chặn DNS rebinding); request ghi phải có
 * header `X-Runner-UI` (trang khác không gửi được header lạ mà không qua preflight CORS — server không trả CORS) và `Origin` (nếu có) đúng địa
 * chỉ này. Không API nào trả token.
 */
const PAGE = pageHtml as unknown as string;

export const DEFAULT_UI_PORT = 7420;
export const UI_HEADER = 'x-runner-ui';

export interface UiContext {
  config: RunnerConfig;
  store: Store;
  runner: Runner;
  configPath: string;
  mode: 'live' | 'config';
}

export interface UiOptions {
  port: number;
  /** Áp dụng cấu hình mới: `live` → khởi động lại runner; `config` → đọc lại cấu hình (server tự làm, không cần hàm này). */
  apply?: (when: 'now' | 'idle') => void;
  /** `config`: đọc lại cấu hình sau khi lưu. */
  reload?: () => UiContext;
}

interface DoctorRun {
  running: boolean;
  startedAt: string;
  finishedAt?: string;
  steps: number;
  lastStep?: string;
  findings: Finding[];
  error?: string;
}

class HttpError extends Error {
  constructor(
    readonly status: number,
    message: string,
    readonly problems?: string[],
  ) {
    super(message);
  }
}

const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
  });

const JOB_STATUSES: JobStatus[] = ['queued', 'running', 'done', 'failed', 'skipped'];

export class UiServer {
  private server?: ReturnType<typeof Bun.serve>;
  private loadedMtime: number;
  private doctorRun?: DoctorRun;
  private cleaning = false;
  private syncing = false;
  private applying?: 'now' | 'idle';

  constructor(
    private ctx: UiContext,
    private readonly o: UiOptions,
  ) {
    this.loadedMtime = this.mtime();
  }

  get url() {
    return `http://127.0.0.1:${this.o.port}`;
  }

  start() {
    this.server = Bun.serve({
      hostname: '127.0.0.1',
      port: this.o.port,
      idleTimeout: 60,
      fetch: (req) => this.handle(req),
    });
    return this;
  }

  stop() {
    this.server?.stop(true);
  }

  /** Đổi sang ngữ cảnh mới (lệnh `ui` đọc lại cấu hình sau khi lưu). */
  use(ctx: UiContext) {
    this.ctx = ctx;
    this.loadedMtime = this.mtime();
  }

  private mtime() {
    try {
      return statSync(this.ctx.configPath).mtimeMs;
    } catch {
      return 0;
    }
  }

  // ---------------- định tuyến ----------------

  async handle(req: Request): Promise<Response> {
    const url = new URL(req.url);
    const host = req.headers.get('host') ?? '';
    if (host !== `127.0.0.1:${this.o.port}` && host !== `localhost:${this.o.port}`)
      return new Response('Host không hợp lệ', { status: 403 });
    if (req.method !== 'GET') {
      const origin = req.headers.get('origin');
      if (req.headers.get(UI_HEADER) !== '1' || (origin && origin !== `http://${host}`))
        return json({ error: 'Request không đến từ giao diện runner' }, 403);
    }
    try {
      if (url.pathname === '/' && req.method === 'GET')
        return new Response(PAGE, {
          headers: {
            'content-type': 'text/html; charset=utf-8',
            'cache-control': 'no-store',
            'x-frame-options': 'DENY',
            'content-security-policy':
              "default-src 'self'; script-src 'unsafe-inline'; style-src 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; img-src 'self' data:; frame-ancestors 'none'",
          },
        });
      if (url.pathname === '/api/live/stream') return this.stream(req);
      const body = req.method === 'GET' || req.method === 'DELETE' ? {} : await req.json().catch(() => ({}));
      return json(await this.route(req.method, url, body as Record<string, any>));
    } catch (e) {
      if (e instanceof HttpError) return json({ error: e.message, problems: e.problems }, e.status);
      if (e instanceof EditError) return json({ error: e.message }, 400);
      log('warn', 'giao diện web: lỗi xử lý request', { path: url.pathname, error: errText(e) });
      return json({ error: errText(e) }, 500);
    }
  }

  private async route(method: string, url: URL, body: Record<string, any>): Promise<unknown> {
    const p = url.pathname;
    const seg = p.split('/').filter(Boolean).map(decodeURIComponent);
    const is = (m: string, path: string) => m === method && path === p;
    if (is('GET', '/api/state')) return this.state();
    if (is('GET', '/api/overview')) return this.overview();
    if (is('GET', '/api/jobs')) return this.jobs(url.searchParams);
    if (method === 'GET' && seg[1] === 'jobs' && seg.length === 3) return this.job(Number(seg[2]));
    if (method === 'POST' && seg[1] === 'jobs' && seg[3] === 'stop') return this.stopJob(Number(seg[2]));
    if (method === 'POST' && seg[1] === 'jobs' && seg[3] === 'cancel') return this.cancelJob(Number(seg[2]));
    if (is('POST', '/api/run-now')) return this.runNow(String(body.agent ?? ''), String(body.task ?? ''));
    if (is('POST', '/api/sync-tasks')) return this.syncTasks();
    if (is('POST', '/api/pause')) return this.pause(!!body.paused);
    if (is('GET', '/api/live')) return { events: live.events, logs: live.logs };
    if (is('GET', '/api/config')) return this.configView();
    if (is('PUT', '/api/config/runner')) return this.save(patchRunner(this.raw(), body as Partial<RunnerView>));
    if (is('POST', '/api/config/agents')) return this.save(upsertAgent(this.raw(), null, body as AgentInput));
    if (is('POST', '/api/config/check-agent')) return this.checkAgent(body as { original?: string; agent: AgentInput });
    if (seg[1] === 'config' && seg[2] === 'agents' && seg.length === 4) {
      if (method === 'PUT') return this.save(upsertAgent(this.raw(), seg[3]!, body as AgentInput));
      if (method === 'DELETE') return this.save(deleteAgent(this.raw(), seg[3]!));
    }
    if (seg[1] === 'config' && seg[2] === 'agents' && seg[4] === 'projects') {
      if (method === 'POST' && seg.length === 5)
        return this.save(upsertProject(this.raw(), seg[3]!, null, body as ProjectInput));
      if (method === 'PUT' && seg.length === 6)
        return this.save(upsertProject(this.raw(), seg[3]!, seg[5]!, body as ProjectInput));
      if (method === 'DELETE' && seg.length === 6) return this.save(deleteProject(this.raw(), seg[3]!, seg[5]!));
    }
    if (is('POST', '/api/apply')) return this.apply(body.when === 'idle' ? 'idle' : 'now');
    if (is('POST', '/api/doctor')) return this.startDoctor(body);
    if (is('GET', '/api/doctor')) return this.doctorState();
    if (is('GET', '/api/costs')) return costs(this.ctx.store, this.days(url.searchParams.get('days')));
    if (is('POST', '/api/usage/push')) return this.pushUsage(!!body.dryRun);
    if (is('POST', '/api/cleanup')) return this.cleanup(!!body.dryRun);
    throw new HttpError(404, `Không có ${method} ${p}`);
  }

  // ---------------- trạng thái ----------------

  private state() {
    const { runner, store, config } = this.ctx;
    const counts = store.jobCounts(vnDayStart());
    return {
      mode: this.ctx.mode,
      host: hostname(),
      configPath: this.ctx.configPath,
      started: !!runner.startedAt,
      startedAt: runner.startedAt,
      paused: runner.paused,
      applying: this.applying,
      maxParallel: config.maxParallel,
      counts,
      todayCost: store.costs(vnDayStart()).reduce((a, r) => a + (r.cost ?? 0), 0),
      configChanged: this.mtime() !== this.loadedMtime,
    };
  }

  private overview() {
    return { agents: agentCards(this.ctx.runner, this.ctx.store), feed: recentFeed(this.ctx.store) };
  }

  private jobs(q: URLSearchParams) {
    const status = q.get('status') as JobStatus | null;
    const page = Math.max(1, Number(q.get('page')) || 1);
    const size = Math.min(100, Math.max(5, Number(q.get('size')) || 20));
    const { jobs, total } = this.ctx.store.listJobs({
      status: status && JOB_STATUSES.includes(status) ? status : undefined,
      agent: q.get('agent') || undefined,
      kind: q.get('kind') || undefined,
      q: q.get('q')?.trim() || undefined,
      limit: size,
      offset: (page - 1) * size,
    });
    return { jobs: jobs.map(jobView), total, page, size };
  }

  private job(id: number) {
    const j = this.ctx.store.getJob(id);
    if (!j) throw new HttpError(404, `Không có job #${id}`);
    const s = this.ctx.store.session(j.key);
    return {
      job: jobView(j),
      session: s ? { branch: s.branch, worktree: s.worktree, sessionId: s.session_id, cleanedAt: s.cleaned_at } : null,
      log: jobLog(this.ctx.config, id),
      events: live.eventsOf(id),
    };
  }

  // ---------------- thao tác job (chỉ khi runner chạy) ----------------

  private needLive() {
    if (!this.ctx.runner.startedAt) throw new HttpError(409, 'Runner đang tắt — mở bằng `start --ui` để thao tác job');
  }

  private stopJob(id: number) {
    this.needLive();
    if (!this.ctx.runner.stopJob(id)) throw new HttpError(409, `Job #${id} không còn chạy`);
    log('info', 'giao diện web: dừng job', { job: id });
    return { ok: true };
  }

  private cancelJob(id: number) {
    if (!this.ctx.store.cancelQueued(id, 'huỷ từ giao diện web'))
      throw new HttpError(409, `Job #${id} không còn ở hàng đợi`);
    log('info', 'giao diện web: huỷ job đang chờ', { job: id });
    return { ok: true };
  }

  private async runNow(agent: string, task: string) {
    this.needLive();
    const s = this.ctx.runner.agents.get(agent.toUpperCase());
    if (!s) throw new HttpError(400, `Không có agent ${agent}`);
    if (!s.enabled)
      throw new HttpError(409, `Agent ${s.cfg.employeeCode} đang tắt${s.problem ? `: ${s.problem}` : ''}`);
    if (!/^[A-Za-z0-9-]{2,40}$/.test(task.trim())) throw new HttpError(400, 'Mã việc không hợp lệ (vd TEST-297)');
    const found = (await s.hub.getTask(task.trim()))?.task;
    if (!found?.id || !found.projectId || !found.code) throw new HttpError(404, `Không đọc được việc ${task}`);
    const id = await this.ctx.runner.accept(
      s,
      {
        kind: 'task',
        employee_code: s.cfg.employeeCode,
        project_id: found.projectId,
        task_id: found.id,
        task_code: found.code,
      },
      { retry: false },
    );
    if (!id)
      throw new HttpError(409, 'Việc không xếp được (không giao cho agent, đã có job đang chờ / chạy — xem log)');
    log('info', 'giao diện web: chạy ngay một việc', { agent: s.cfg.employeeCode, task: found.code, job: id });
    return { job: id };
  }

  /** Hỏi lại OfficeHub việc đang giao cho mọi agent đang bật rồi xếp hàng việc cần làm — cùng luồng bắt bù lúc khởi động. */
  private async syncTasks() {
    this.needLive();
    if (this.syncing) throw new HttpError(409, 'Đang đồng bộ — chờ lượt trước xong');
    const { runner } = this.ctx;
    this.syncing = true;
    try {
      const enabled = [...runner.agents.values()].filter((s) => s.enabled);
      const agents = await Promise.all(
        enabled.map(async (s) => {
          const r = await runner
            .syncTasks(s, 'giao diện web: đồng bộ việc')
            .catch((e) => ({ ok: false as const, reason: errText(e) }));
          return { agent: s.cfg.employeeCode, ...(r.ok ? r.value : { error: r.reason }) };
        }),
      );
      return { agents, paused: runner.paused };
    } finally {
      this.syncing = false;
    }
  }

  private pause(paused: boolean) {
    this.needLive();
    this.ctx.runner.paused = paused;
    log('info', paused ? 'giao diện web: tạm dừng nhận job mới' : 'giao diện web: nhận job trở lại');
    return { paused };
  }

  // ---------------- cấu hình ----------------

  private raw() {
    return readRaw(this.ctx.configPath);
  }

  private configView() {
    const raw = this.raw();
    const runtime = this.ctx.runner.agents;
    const agents = agentsOf(raw).map((a) => {
      const v = agentView(a);
      const s = runtime.get(v.employeeCode);
      return {
        ...v,
        name: s?.employeeName,
        enabled: s?.enabled,
        problem: s?.problem,
        projects: v.projects.map((p) => ({
          ...p,
          problem: s?.cfg.projects.find((x) => x.projectCode === p.project)?.problem,
        })),
      };
    });
    const { problems, config } = validate(raw);
    return {
      runner: runnerView(config ?? this.ctx.config, raw),
      agents,
      problems,
      configPath: this.ctx.configPath,
    };
  }

  /** Kiểm + ghi `agents.yaml`; lệnh `ui` đọc lại cấu hình ngay. */
  private save(raw: Record<string, any>) {
    const { problems } = validate(raw);
    if (problems.length) throw new HttpError(400, 'Cấu hình không hợp lệ', problems);
    const { backup } = saveRaw(this.ctx.configPath, raw);
    log('info', 'giao diện web: đã lưu agents.yaml', { backup });
    if (this.ctx.mode === 'config' && this.o.reload) this.use(this.o.reload());
    return { ok: true, backup, restartNeeded: this.ctx.mode === 'live' };
  }

  private apply(when: 'now' | 'idle') {
    if (this.ctx.mode !== 'live' || !this.o.apply) {
      if (this.o.reload) this.use(this.o.reload());
      return { ok: true, reloaded: true };
    }
    if (this.applying) return { ok: true, applying: this.applying };
    this.applying = when;
    log('info', `giao diện web: áp dụng cấu hình mới (${when === 'now' ? 'ngay' : 'khi rảnh'})`);
    setTimeout(() => this.o.apply!(when), 50);
    return { ok: true, applying: when };
  }

  /** "Kiểm tra" một agent theo bản nháp trên form (chưa lưu): đọc cấu hình nháp, chạy doctor riêng agent đó trên một runner tạm. */
  private async checkAgent(b: { original?: string; agent: AgentInput }) {
    const raw = upsertAgent(this.raw(), b.original || null, b.agent);
    const { problems, config } = validate(raw);
    const code = String(b.agent?.employeeCode ?? '').toUpperCase();
    const own = problems.filter((x) => x.includes(`agents[`)); // lỗi khác của file vẫn hiện
    if (!config) return { problems: own.length ? own : problems, findings: [] };
    const temp = new Runner(config, this.ctx.store);
    const findings = await temp.checkAgents({ only: code, telegram: true, modelCheck: false });
    return { problems: [], findings };
  }

  // ---------------- doctor ----------------

  private startDoctor(b: Record<string, any>) {
    if (this.doctorRun?.running) return this.doctorRun;
    const run: DoctorRun = { running: true, startedAt: new Date().toISOString(), steps: 0, findings: [] };
    this.doctorRun = run;
    const raw = this.raw();
    const { problems, config } = validate(raw);
    if (!config) {
      run.running = false;
      run.error = `agents.yaml không hợp lệ: ${problems.join('; ')}`;
      return run;
    }
    // runner tạm từ cấu hình đang lưu: không bật / tắt agent của runner đang chạy
    const temp = new Runner(config, this.ctx.store);
    const progress: DoctorProgress = {
      step: (text, agent) => {
        run.steps++;
        run.lastStep = agent ? `${agent}: ${text}` : text;
      },
      finding: (f) => run.findings.push(f),
    };
    void temp
      .checkAgents({
        only: b.agent ? String(b.agent).toUpperCase() : undefined,
        telegram: b.telegram !== false,
        modelCheck: b.modelCheck === true,
        progress,
      })
      .catch((e) => {
        run.error = errText(e);
      })
      .finally(() => {
        run.running = false;
        run.finishedAt = new Date().toISOString();
      });
    return run;
  }

  private doctorState() {
    const r = this.doctorRun;
    return r ? { ...r, groups: groupFindings(r.findings) } : null;
  }

  // ---------------- chi phí / dọn dẹp ----------------

  private days(v: string | null) {
    const n = Number(v);
    return [1, 7, 30].includes(n) ? n : 7;
  }

  private async pushUsage(dryRun: boolean) {
    const out = { sent: 0, rejected: 0, stopped: [] as string[] };
    if (dryRun) return { pending: this.ctx.store.pendingUsageAgents() };
    for (const s of this.ctx.runner.agents.values()) {
      const r = await s.usage.flush({ all: true });
      out.sent += r.sent;
      out.rejected += r.rejected;
      if (r.stopped) out.stopped.push(`${s.cfg.employeeCode}: ${r.stopped}`);
    }
    return out;
  }

  private async cleanup(dryRun: boolean) {
    if (this.cleaning) throw new HttpError(409, 'Đang dọn — chờ lượt trước xong');
    this.cleaning = true;
    try {
      const r = await this.ctx.runner.cleanup({ dryRun });
      return {
        ...r,
        items: r.items.map((i) => ({ ...i, size: formatBytes(i.bytes) })),
        total: formatBytes(r.bytes),
        logSize: formatBytes(r.logBytes),
      };
    } finally {
      this.cleaning = false;
    }
  }

  // ---------------- trực tiếp (SSE) ----------------

  private stream(req: Request): Response {
    const enc = new TextEncoder();
    let off: (() => void) | undefined;
    let ping: ReturnType<typeof setInterval> | undefined;
    const body = new ReadableStream<Uint8Array>({
      start: (c) => {
        const send = (item: LiveItem) => {
          try {
            c.enqueue(enc.encode(`event: ${item.type}\ndata: ${JSON.stringify(item.data)}\n\n`));
          } catch {
            off?.();
          }
        };
        off = live.subscribe(send);
        ping = setInterval(() => {
          try {
            c.enqueue(enc.encode(': ping\n\n'));
          } catch {
            clearInterval(ping);
          }
        }, 15_000);
        req.signal.addEventListener('abort', () => {
          off?.();
          clearInterval(ping);
          try {
            c.close();
          } catch {
            /* đã đóng */
          }
        });
      },
      cancel: () => {
        off?.();
        clearInterval(ping);
      },
    });
    return new Response(body, {
      headers: { 'content-type': 'text/event-stream', 'cache-control': 'no-store', connection: 'keep-alive' },
    });
  }
}
