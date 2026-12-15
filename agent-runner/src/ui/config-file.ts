import { chmodSync, copyFileSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { ConfigError, parseConfig, type RunnerConfig } from '../config';

/**
 * Sửa `agents.yaml` từ giao diện web (TEST-296). Làm trên bản YAML THÔ (giữ nguyên các khoá giao diện không biết, vd `executor.args`,
 * `workspace.builtin_tools`), kiểm bằng {@link parseConfig} TRƯỚC khi ghi; ghi = sao lưu file cũ `agents.yaml.bak-<giờ>` rồi ghi đè (chmod 600).
 * Ghi lại bằng `Bun.YAML.stringify` nên mất chú thích của file — bản sao lưu còn đủ.
 *
 * Token (`token`, `telegram_token`) KHÔNG BAO GIỜ trả ra giao diện: chỉ báo đã có, gửi giá trị mới thì thay, bỏ trống thì giữ.
 */
type Raw = Record<string, any>;

export const readRaw = (path: string): Raw => (Bun.YAML.parse(readFileSync(path, 'utf8')) ?? {}) as Raw;

const obj = (v: unknown): Raw => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Raw) : {});
const text = (v: unknown) => (typeof v === 'string' ? v.trim() : v === undefined || v === null ? '' : String(v).trim());

/** Đặt khoá; giá trị rỗng / undefined → xoá khoá (dùng mặc định của runner). */
function put(o: Raw, key: string, v: unknown) {
  if (v === undefined || v === null || v === '' || (Array.isArray(v) && v.length === 0)) delete o[key];
  else o[key] = v;
}

const numOrEmpty = (v: unknown) => {
  if (v === undefined || v === null || v === '') return undefined;
  const n = Number(v);
  return Number.isFinite(n) ? n : v;
};

// ---------------- Xem ----------------

export interface RepoView {
  name: string;
  path: string;
}
export interface ProjectView {
  agent: string;
  project: string;
  repos: RepoView[];
  /** true = khai bằng `repos` (nhiều repo). */
  multi: boolean;
  baseBranch: string;
  /** '' = theo workspace của agent. */
  mode: string;
}
export interface AgentView {
  employeeCode: string;
  telegramBot: string;
  hasTelegramToken: boolean;
  hasToken: boolean;
  envFile: string;
  workspace: { mode: string; allowBaseBranch: boolean; allowEnvFiles: boolean };
  executor: {
    kind: string;
    bin: string;
    model: string;
    home: string;
    timeoutMin: number | '';
    maxBudgetUsd: number | '';
    maxTurns: number | '';
  };
  projects: ProjectView[];
}
export interface RunnerView {
  mcpUrl: string;
  groupChatId: string;
  telegramApiUrl: string;
  gitBin: string;
  dataDir: string;
  worktreesDir: string;
  maxParallel: number;
  baseBranch: string;
  activityStream: boolean;
  startupCatchup: boolean;
  mcpCodeMode: string[];
  logFormat: string;
  cleanup: { enabled: boolean; afterDoneHours: number; staleDays: number; logsKeepDays: number };
}

const projectView = (agent: string, p: Raw): ProjectView => {
  const multi = Array.isArray(p.repos);
  const repos: RepoView[] = multi
    ? p.repos.map((r: Raw) => ({ name: text(r?.name), path: text(r?.path) }))
    : p.repo
      ? [{ name: '', path: text(p.repo) }]
      : [];
  return {
    agent,
    project: text(p.project).toUpperCase(),
    repos,
    multi,
    baseBranch: text(p.base_branch),
    mode: text(obj(p.workspace).mode),
  };
};

export function agentView(a: Raw): AgentView {
  const ws = obj(a.workspace),
    ex = obj(a.executor);
  const code = text(a.employee_code).toUpperCase();
  const n = (v: unknown): number | '' => (typeof v === 'number' ? v : '');
  return {
    employeeCode: code,
    telegramBot: text(a.telegram_bot),
    hasTelegramToken: !!text(a.telegram_token),
    hasToken: !!text(a.token),
    envFile: text(a.env_file),
    workspace: {
      mode: text(ws.mode) || 'worktree',
      allowBaseBranch: ws.allow_base_branch === true,
      allowEnvFiles: ws.allow_env_files === true,
    },
    executor: {
      kind: text(ex.kind),
      bin: text(ex.bin),
      model: text(ex.model),
      home: text(ex.home),
      timeoutMin: n(ex.timeout_min),
      maxBudgetUsd: n(ex.max_budget_usd),
      maxTurns: n(ex.max_turns),
    },
    projects: (Array.isArray(a.projects) ? a.projects : []).map((p: Raw) => projectView(code, obj(p))),
  };
}

/** Phần chung của runner, đã điền mặc định (lấy từ cấu hình đã đọc để khớp đúng giá trị runner dùng). */
export function runnerView(c: RunnerConfig, raw: Raw): RunnerView {
  return {
    mcpUrl: c.mcpUrl,
    groupChatId: c.groupChatId,
    telegramApiUrl: c.telegramApiUrl,
    gitBin: text(obj(raw.git).executable),
    dataDir: c.dataDir,
    worktreesDir: c.worktreesDir,
    maxParallel: c.maxParallel,
    baseBranch: c.baseBranch,
    activityStream: c.activityStream,
    startupCatchup: c.startupCatchup,
    mcpCodeMode: [...c.mcpCodeMode],
    logFormat: c.logFormat,
    cleanup: { ...c.cleanup },
  };
}

export const agentsOf = (raw: Raw): Raw[] => (Array.isArray(raw.agents) ? raw.agents : []);

// ---------------- Sửa (trên bản sao, chưa ghi) ----------------

export class EditError extends Error {}

const clone = (raw: Raw): Raw => structuredClone(raw);

function findAgent(raw: Raw, code: string): Raw {
  const a = agentsOf(raw).find((x) => text(x?.employee_code).toUpperCase() === code.toUpperCase());
  if (!a) throw new EditError(`Không thấy agent ${code} trong agents.yaml`);
  return a;
}

export function patchRunner(raw: Raw, b: Partial<RunnerView>): Raw {
  const r = clone(raw);
  const oh = (r.officehub = obj(r.officehub)),
    tg = (r.telegram = obj(r.telegram)),
    git = (r.git = obj(r.git)),
    rn = (r.runner = obj(r.runner));
  if (b.mcpUrl !== undefined) put(oh, 'mcp_url', text(b.mcpUrl));
  if (b.groupChatId !== undefined) put(tg, 'group_chat_id', text(b.groupChatId));
  if (b.telegramApiUrl !== undefined)
    put(tg, 'api_url', text(b.telegramApiUrl) === 'https://api.telegram.org' ? '' : text(b.telegramApiUrl));
  if (b.gitBin !== undefined) put(git, 'executable', text(b.gitBin));
  if (!Object.keys(git).length) delete r.git;
  if (b.dataDir !== undefined) put(rn, 'data_dir', text(b.dataDir));
  if (b.worktreesDir !== undefined) put(rn, 'worktrees_dir', text(b.worktreesDir));
  if (b.maxParallel !== undefined) put(rn, 'max_parallel', numOrEmpty(b.maxParallel));
  if (b.baseBranch !== undefined) put(rn, 'base_branch', text(b.baseBranch));
  if (b.activityStream !== undefined) put(rn, 'activity_stream', b.activityStream ? undefined : false);
  if (b.startupCatchup !== undefined) put(rn, 'startup_catchup', b.startupCatchup ? undefined : false);
  if (b.mcpCodeMode !== undefined) put(rn, 'mcp_codemode', b.mcpCodeMode);
  if (b.logFormat !== undefined) put(rn, 'log_format', b.logFormat === 'auto' ? '' : b.logFormat);
  if (b.cleanup) {
    const cl = obj(rn.cleanup);
    put(cl, 'enabled', b.cleanup.enabled === false ? false : undefined);
    put(cl, 'after_done_hours', numOrEmpty(b.cleanup.afterDoneHours));
    put(cl, 'stale_days', numOrEmpty(b.cleanup.staleDays));
    put(cl, 'logs_keep_days', numOrEmpty(b.cleanup.logsKeepDays));
    put(rn, 'cleanup', Object.keys(cl).length ? cl : undefined);
  }
  return r;
}

/** Thân request sửa / thêm agent. Token bỏ trống = giữ token cũ. `firstProject` chỉ dùng khi thêm agent có repo. */
export interface AgentInput {
  employeeCode: string;
  telegramBot: string;
  telegramToken?: string;
  token?: string;
  envFile?: string;
  workspace: { mode: string; allowBaseBranch?: boolean; allowEnvFiles?: boolean };
  executor: {
    kind: string;
    bin: string;
    model?: string;
    home?: string;
    timeoutMin?: number | string;
    maxBudgetUsd?: number | string;
    maxTurns?: number | string;
  };
  firstProject?: { project: string; repo: string; baseBranch?: string };
}

/** Thêm (`original` trống) hoặc sửa agent `original`. */
export function upsertAgent(raw: Raw, original: string | null, b: AgentInput): Raw {
  const r = clone(raw);
  const list = (r.agents = agentsOf(r));
  const a: Raw = original ? findAgent(r, original) : {};
  if (!original) list.push(a);
  put(a, 'employee_code', text(b.employeeCode).toUpperCase());
  put(a, 'telegram_bot', text(b.telegramBot));
  if (text(b.telegramToken)) a.telegram_token = text(b.telegramToken);
  if (text(b.token)) a.token = text(b.token);
  if (b.envFile !== undefined) put(a, 'env_file', text(b.envFile));
  const ws = obj(a.workspace);
  put(ws, 'mode', b.workspace.mode === 'worktree' ? undefined : b.workspace.mode);
  put(ws, 'allow_base_branch', b.workspace.allowBaseBranch ? true : undefined);
  put(ws, 'allow_env_files', b.workspace.allowEnvFiles ? true : undefined);
  put(a, 'workspace', Object.keys(ws).length ? ws : undefined);
  const ex = obj(a.executor);
  // đổi loại CLI: bỏ tham số riêng của CLI cũ (args / resume_args / output của custom)
  if (ex.kind && ex.kind !== b.executor.kind) for (const k of ['args', 'resume_args', 'output']) delete ex[k];
  put(ex, 'kind', text(b.executor.kind));
  put(ex, 'bin', text(b.executor.bin));
  if (b.executor.model !== undefined) put(ex, 'model', text(b.executor.model));
  if (b.executor.home !== undefined) put(ex, 'home', text(b.executor.home));
  if (b.executor.timeoutMin !== undefined) put(ex, 'timeout_min', numOrEmpty(b.executor.timeoutMin));
  if (b.executor.maxBudgetUsd !== undefined) put(ex, 'max_budget_usd', numOrEmpty(b.executor.maxBudgetUsd));
  if (b.executor.maxTurns !== undefined) put(ex, 'max_turns', numOrEmpty(b.executor.maxTurns));
  a.executor = ex;
  if (b.workspace.mode === 'none') delete a.projects;
  else if (!original && b.firstProject && text(b.firstProject.project))
    a.projects = [
      Object.fromEntries(
        Object.entries({
          project: text(b.firstProject.project).toUpperCase(),
          repo: text(b.firstProject.repo),
          base_branch: text(b.firstProject.baseBranch),
        }).filter(([, v]) => v),
      ),
    ];
  return r;
}

export function deleteAgent(raw: Raw, code: string): Raw {
  const r = clone(raw);
  findAgent(r, code);
  r.agents = agentsOf(r).filter((x) => text(x?.employee_code).toUpperCase() !== code.toUpperCase());
  return r;
}

/** Thân request sửa / thêm một mục `projects` của agent. `repos` một phần tử không tên = khai `repo` đơn. `mode` '' = theo agent. */
export interface ProjectInput {
  project: string;
  repos: RepoView[];
  multi: boolean;
  baseBranch?: string;
  mode?: string;
}

export function upsertProject(raw: Raw, agent: string, original: string | null, b: ProjectInput): Raw {
  const r = clone(raw);
  const a = findAgent(r, agent);
  const list: Raw[] = (a.projects = Array.isArray(a.projects) ? a.projects : []);
  let p: Raw | undefined;
  if (original) {
    p = list.find((x) => text(x?.project).toUpperCase() === original.toUpperCase());
    if (!p) throw new EditError(`Agent ${agent} không có dự án ${original}`);
  } else {
    p = {};
    list.push(p);
  }
  put(p, 'project', text(b.project).toUpperCase());
  const repos = (b.repos ?? [])
    .map((x) => ({ name: text(x.name), path: text(x.path) }))
    .filter((x) => x.name || x.path);
  delete p.repo;
  delete p.repos;
  if (b.multi) p.repos = repos;
  else put(p, 'repo', repos[0]?.path);
  put(p, 'base_branch', text(b.baseBranch));
  const ws = obj(p.workspace);
  if (!text(b.mode)) delete p.workspace;
  else p.workspace = { ...ws, mode: text(b.mode) };
  return r;
}

export function deleteProject(raw: Raw, agent: string, project: string): Raw {
  const r = clone(raw);
  const a = findAgent(r, agent);
  const list: Raw[] = Array.isArray(a.projects) ? a.projects : [];
  if (!list.some((x) => text(x?.project).toUpperCase() === project.toUpperCase()))
    throw new EditError(`Agent ${agent} không có dự án ${project}`);
  a.projects = list.filter((x) => text(x?.project).toUpperCase() !== project.toUpperCase());
  return r;
}

// ---------------- Kiểm + ghi ----------------

/** Kiểm cấu hình mới: trả danh sách lỗi (rỗng = hợp lệ) và cấu hình đã đọc. */
export function validate(raw: Raw): { problems: string[]; config?: RunnerConfig } {
  try {
    return { problems: [], config: parseConfig(clone(raw)) };
  } catch (e) {
    if (e instanceof ConfigError) return { problems: e.problems };
    throw e;
  }
}

const stamp = (d: Date) => {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
};

const HEADER = `# Ghi bởi giao diện web của runner (TEST-296) — chú thích của bản cũ còn trong file .bak-… cùng thư mục.
# Có token → KHÔNG commit, chmod 600.
`;

/**
 * Ghi cấu hình đã kiểm: sao lưu file cũ (`<file>.bak-YYYYMMDD-HHMMSS`, chmod 600), ghi file tạm rồi đổi tên (không để file dở). Không hợp lệ → ném
 * {@link ConfigError}, không ghi gì.
 */
export function saveRaw(path: string, raw: Raw, now = new Date()): { backup: string } {
  const { problems } = validate(raw);
  if (problems.length) throw new ConfigError(problems);
  const backup = `${path}.bak-${stamp(now)}`;
  copyFileSync(path, backup);
  chmodSync(backup, 0o600);
  const tmp = `${path}.tmp-${process.pid}`;
  writeFileSync(tmp, HEADER + Bun.YAML.stringify(raw, null, 2) + '\n', { mode: 0o600 });
  chmodSync(tmp, 0o600);
  renameSync(tmp, path);
  return { backup };
}
