import { existsSync, readFileSync, statSync } from 'node:fs';
import { basename, dirname, isAbsolute, relative, resolve } from 'node:path';
import { adapters, type ExecutorKind, isExecutorKind } from './executor/run';

export interface ExecutorConfig {
  kind: ExecutorKind;
  bin: string;
  model?: string;
  home?: string;
  timeoutMin: number;
  maxBudgetUsd?: number;
  maxTurns?: number;
  light?: { model?: string; maxBudgetUsd?: number; maxTurns?: number };
  extraArgs: string[];
  requiredBins: string[];
  args?: string[];
  resumeArgs?: string[];
  outputFormat: 'text' | 'json';
}

export type WorkspaceMode = 'worktree' | 'in_place' | 'none' | 'review';

export interface WorkspaceConfig {
  mode: WorkspaceMode;
  allowBaseBranch: boolean;
  allowEnvFiles: boolean;
  builtinTools: boolean;
  projectSkills: boolean;
  projectCommands: boolean;
}

export interface ProjectRepo {
  name: string;
  path: string;
}

export interface ProjectWorkspace {
  projectCode: string;
  projectId?: string;
  repos: ProjectRepo[];
  baseBranch: string;
  workspace: WorkspaceConfig;
  problem?: string;
}

export interface AgentConfig {
  employeeCode: string;
  telegramBot: string;
  telegramToken: string;
  token: string;
  envFile?: string;
  workspace: WorkspaceConfig;
  projects: ProjectWorkspace[];
  executor: ExecutorConfig;
}

export interface CleanupConfig {
  enabled: boolean;
  afterDoneHours: number;
  staleDays: number;
  logsKeepDays: number;
}

export interface RunnerConfig {
  mcpUrl: string;
  telegramApiUrl: string;
  groupChatId: string;
  dataDir: string;
  worktreesDir: string;
  maxParallel: number;
  baseBranch: string;
  logFormat: 'auto' | 'json' | 'pretty';
  activityStream: boolean;
  startupCatchup: boolean;
  gitBin: string;
  mcpCodeMode: CodeModeKind[];
  cleanup: CleanupConfig;
  agents: AgentConfig[];
}

export const CODE_MODE_KINDS = ['chat', 'meeting'] as const;
export type CodeModeKind = (typeof CODE_MODE_KINDS)[number];

export const codeModeFor = (c: Pick<RunnerConfig, 'mcpCodeMode'>, kind: string): boolean =>
  (c.mcpCodeMode as readonly string[]).includes(kind);

export class ConfigError extends Error {
  constructor(public readonly problems: string[]) {
    super('Cấu hình runner không hợp lệ:\n- ' + problems.join('\n- '));
  }
}

const BRANCH_NAME = /^[A-Za-z0-9_][A-Za-z0-9._/-]*$/;

const REPO_NAME = /^[a-z0-9][a-z0-9-]{0,39}$/;

const PROJECT_CODE = /^[A-Z0-9][A-Z0-9._-]{0,39}$/;

export const defaultWorkspace = (a: AgentConfig): ProjectWorkspace | null =>
  a.workspace.mode === 'none' ? { projectCode: '', repos: [], baseBranch: '', workspace: a.workspace } : null;

export const multiRepo = (w: Pick<ProjectWorkspace, 'repos'>) => w.repos.length > 1;

export const agentWorkspaces = (a: AgentConfig): ProjectWorkspace[] => {
  const fallback = defaultWorkspace(a);
  return fallback ? [fallback, ...a.projects] : [...a.projects];
};

export const declaredProject = (a: AgentConfig, projectId: string): ProjectWorkspace | undefined =>
  a.projects.find((p) => !!p.projectId && p.projectId.toLowerCase() === projectId.toLowerCase());

export function workspaceFor(a: AgentConfig, projectId: string): ProjectWorkspace | null {
  const declared = declaredProject(a, projectId);
  if (declared) return declared.problem ? null : declared;
  return defaultWorkspace(a);
}

export const repoBaseBranches = (config: Pick<RunnerConfig, 'agents'>, repo: string): string[] =>
  [
    ...new Set(
      config.agents
        .flatMap(agentWorkspaces)
        .filter((w) => w.workspace.mode !== 'none' && w.repos.some((r) => r.path === repo))
        .map((w) => w.baseBranch),
    ),
  ].sort();

const str = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim() : undefined);
const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : undefined);
const int = (v: unknown) => (typeof v === 'number' && Number.isInteger(v) ? v : undefined);
const strList = (v: unknown) =>
  Array.isArray(v) && v.every((x) => typeof x === 'string') ? (v as string[]) : undefined;

export const normalizeBot = (v: string) => '@' + v.trim().replace(/^@/, '').toLowerCase();

export const isInside = (child: string, parent: string) => {
  const rel = relative(resolve(parent), resolve(child));
  return rel === '' || (!rel.startsWith('..') && !isAbsolute(rel));
};

export function parseConfig(raw: unknown): RunnerConfig {
  const p: string[] = [];
  const o = (raw ?? {}) as Record<string, any>;
  const oh = o.officehub ?? {},
    tg = o.telegram ?? {},
    rn = o.runner ?? {},
    gt = o.git ?? {};
  const gitBin = str(gt.executable);
  if (gitBin && !isAbsolute(gitBin))
    p.push('git.executable phải là đường dẫn tuyệt đối tới file chạy git (hoặc bỏ trống = git trong PATH)');
  const mcpUrl = str(oh.mcp_url);
  if (!mcpUrl || !/^https?:\/\//.test(mcpUrl)) p.push('officehub.mcp_url phải là URL http(s) tới /mcp');
  const groupChatId = str(String(tg.group_chat_id ?? ''));
  if (!groupChatId || !/^-?\d+$/.test(groupChatId)) p.push('telegram.group_chat_id phải là số (nhóm dạng -100…)');
  const dataDir = str(rn.data_dir),
    worktreesDir = str(rn.worktrees_dir);
  if (!dataDir || !isAbsolute(dataDir)) p.push('runner.data_dir phải là đường dẫn tuyệt đối');
  if (!worktreesDir || !isAbsolute(worktreesDir)) p.push('runner.worktrees_dir phải là đường dẫn tuyệt đối');
  const logFormat = rn.log_format ?? 'auto';
  if (!['auto', 'json', 'pretty'].includes(logFormat)) p.push('runner.log_format là auto, json hoặc pretty');
  if (rn.activity_stream !== undefined && typeof rn.activity_stream !== 'boolean')
    p.push('runner.activity_stream là true hoặc false');
  const activityStream = rn.activity_stream !== false;
  if (rn.startup_catchup !== undefined && typeof rn.startup_catchup !== 'boolean')
    p.push('runner.startup_catchup là true hoặc false');
  const startupCatchup = rn.startup_catchup !== false;
  const defaultBase = str(rn.base_branch) ?? 'main';
  if (!BRANCH_NAME.test(defaultBase)) p.push('runner.base_branch phải là tên nhánh (vd main, developer)');
  const maxParallel = num(rn.max_parallel) ?? 2;
  if (maxParallel < 1 || maxParallel > 10) p.push('runner.max_parallel từ 1 đến 10');
  const cleanup = parseCleanup(rn.cleanup, p);
  const mcpCodeMode = parseCodeMode(rn.mcp_codemode, p);

  const parseWorkspace = (raw: unknown, at: string): WorkspaceConfig => {
    const w = (raw ?? {}) as Record<string, unknown>;
    const mode = w.mode ?? 'worktree';
    const known = mode === 'worktree' || mode === 'in_place' || mode === 'none' || mode === 'review';
    if (!known) p.push(`${at}.workspace.mode là worktree, in_place, review hoặc none`);
    for (const k of ['allow_base_branch', 'allow_env_files', 'builtin_tools', 'project_skills', 'project_commands'])
      if (w[k] !== undefined && typeof w[k] !== 'boolean') p.push(`${at}.workspace.${k} là true / false`);
    if (w.builtin_tools === true && mode !== 'none')
      p.push(`${at}.workspace.builtin_tools chỉ dùng với mode none (worktree / in_place / review đã có sẵn công cụ)`);
    for (const k of ['project_skills', 'project_commands'])
      if (w[k] !== undefined && mode === 'none')
        p.push(`${at}.workspace.${k} chỉ dùng với mode worktree / in_place / review (mode none không có repo)`);
    return {
      mode: known ? mode : 'worktree',
      allowBaseBranch: w.allow_base_branch === true,
      allowEnvFiles: w.allow_env_files === true,
      builtinTools: w.builtin_tools === true,
      projectSkills: w.project_skills !== false,
      projectCommands: w.project_commands === true,
    };
  };
  const checkRepo = (repo: string | undefined, at: string): boolean => {
    if (!repo || !isAbsolute(repo)) p.push(`${at}.repo phải là đường dẫn tuyệt đối`);
    else if (worktreesDir && isInside(repo, worktreesDir))
      p.push(`${at}: repo không được nằm trong runner.worktrees_dir`);
    else return true;
    return false;
  };
  const parseRepos = (x: any, pt: string): ProjectRepo[] | null => {
    const hasRepo = x?.repo !== undefined && x?.repo !== null;
    const hasRepos = x?.repos !== undefined && x?.repos !== null;
    if (hasRepo && hasRepos) {
      p.push(`${pt}: khai repo HOẶC repos, không khai cả hai`);
      return null;
    }
    if (!hasRepos) {
      const repo = str(x?.repo);
      return checkRepo(repo, pt) ? [{ name: basename(resolve(repo!)), path: resolve(repo!) }] : null;
    }
    if (!Array.isArray(x.repos) || x.repos.length === 0) {
      p.push(`${pt}.repos phải là danh sách có ít nhất một repo ({ name, path })`);
      return null;
    }
    const before = p.length;
    const repos: ProjectRepo[] = [];
    x.repos.forEach((r: any, k: number) => {
      const rt = `${pt}.repos[${k}]`;
      const name = str(r?.name);
      if (!name || !REPO_NAME.test(name)) p.push(`${rt}.name bắt buộc — chữ thường, số, "-" (vd be, fe, app)`);
      else if (repos.some((y) => y.name === name)) p.push(`${rt}.name ${name} bị trùng trong dự án`);
      const path = str(r?.path);
      if (!path || !isAbsolute(path)) p.push(`${rt}.path phải là đường dẫn tuyệt đối`);
      else if (worktreesDir && isInside(path, worktreesDir))
        p.push(`${rt}: path không được nằm trong runner.worktrees_dir`);
      else if (repos.some((y) => y.path === resolve(path))) p.push(`${rt}.path ${path} bị trùng trong dự án`);
      if (name && path) repos.push({ name, path: resolve(path) });
    });
    return p.length === before ? repos : null;
  };

  const agents: AgentConfig[] = [];
  const list = Array.isArray(o.agents) ? o.agents : [];
  if (list.length === 0) p.push('Chưa khai báo agent nào (agents: [...])');
  const seenCodes = new Set<string>(),
    seenBots = new Set<string>();
  list.forEach((a: any, i: number) => {
    const at = `agents[${i}]`;
    const code = str(a?.employee_code)?.toUpperCase();
    if (!code) p.push(`${at}.employee_code bắt buộc`);
    else if (seenCodes.has(code)) p.push(`${at}.employee_code ${code} bị trùng`);
    const bot = str(a?.telegram_bot);
    if (!bot || !/^@?[A-Za-z][A-Za-z0-9_]{1,28}bot$/i.test(bot))
      p.push(`${at}.telegram_bot phải là username bot (kết thúc bằng "bot")`);
    else if (seenBots.has(normalizeBot(bot))) p.push(`${at}.telegram_bot bị trùng`);
    const tgToken = str(a?.telegram_token);
    if (!tgToken || !/^\d{5,15}:[A-Za-z0-9_-]{30,}$/.test(tgToken))
      p.push(`${at}.telegram_token không đúng dạng 123456789:AA…`);
    const token = str(a?.token);
    if (!token || !token.startsWith('ohk_')) p.push(`${at}.token phải là token AI của OfficeHub (ohk_…)`);
    const workspace = parseWorkspace(a?.workspace, at);
    const mode = workspace.mode;
    if (a?.projects !== undefined && !Array.isArray(a.projects))
      p.push(`${at}.projects phải là danh sách (mỗi mục: project, repo / repos, base_branch, workspace)`);
    const projectList: any[] = Array.isArray(a?.projects) ? a.projects : [];
    if (mode === 'none' && projectList.length)
      p.push(`${at}: workspace.mode none (agent nghiệp vụ, không repo) không khai được projects`);
    if (mode !== 'none') {
      if (a?.repo !== undefined && a?.repo !== null)
        p.push(`${at}.repo không còn dùng — chuyển vào ${at}.projects: [{ project: <mã dự án OfficeHub>, repo: … }]`);
      if (Array.isArray(a?.projects) && projectList.length === 0)
        p.push(`${at}.projects phải có ít nhất một dự án (project + repo)`);
      if (a?.projects === undefined || a?.projects === null)
        p.push(
          `${at}.projects bắt buộc — mỗi dự án OfficeHub agent làm một mục (project + repo); agent không repo dùng workspace.mode none`,
        );
    }
    const envFile = str(a?.env_file);
    if (envFile && !isAbsolute(envFile)) p.push(`${at}.env_file phải là đường dẫn tuyệt đối`);
    const e = a?.executor ?? {};
    const kind = e.kind;
    if (!isExecutorKind(kind)) p.push(`${at}.executor.kind phải là ${Object.keys(adapters).join(' hoặc ')}`);
    const bin = str(e.bin);
    if (!bin || !isAbsolute(bin)) p.push(`${at}.executor.bin phải là đường dẫn tuyệt đối tới CLI`);
    const timeoutMin = num(e.timeout_min) ?? 60;
    if (timeoutMin < 1 || timeoutMin > 600) p.push(`${at}.executor.timeout_min từ 1 đến 600`);
    const budget = num(e.max_budget_usd);
    if (budget !== undefined && budget <= 0) p.push(`${at}.executor.max_budget_usd phải > 0`);
    const maxTurns = int(e.max_turns);
    if (e.max_turns !== undefined && (maxTurns === undefined || maxTurns < 1 || maxTurns > 500))
      p.push(`${at}.executor.max_turns là số nguyên từ 1 đến 500`);
    let light: ExecutorConfig['light'];
    if (e.light !== undefined && e.light !== null) {
      const l = e.light;
      if (typeof l !== 'object' || Array.isArray(l))
        p.push(`${at}.executor.light phải là một mục (model / max_budget_usd / max_turns)`);
      else {
        const lb = num(l.max_budget_usd),
          lt = int(l.max_turns);
        if (l.model !== undefined && !str(l.model)) p.push(`${at}.executor.light.model phải là tên model`);
        if (l.max_budget_usd !== undefined && (lb === undefined || lb <= 0))
          p.push(`${at}.executor.light.max_budget_usd phải > 0`);
        if (l.max_turns !== undefined && (lt === undefined || lt < 1 || lt > 500))
          p.push(`${at}.executor.light.max_turns là số nguyên từ 1 đến 500`);
        for (const k of Object.keys(l))
          if (!['model', 'max_budget_usd', 'max_turns'].includes(k))
            p.push(`${at}.executor.light.${k}: không hỗ trợ (chỉ model, max_budget_usd, max_turns)`);
        light = { model: str(l.model), maxBudgetUsd: lb, maxTurns: lt };
      }
    }
    const args = strList(e.args),
      resumeArgs = strList(e.resume_args);
    const requiredBins = strList(e.required_bins) ?? [];
    if (e.required_bins !== undefined && !strList(e.required_bins))
      p.push(`${at}.executor.required_bins là danh sách tên lệnh (vd [ssh, gh, curl])`);
    for (const b of requiredBins)
      if (!(isAbsolute(b) || /^[A-Za-z0-9._+-]+$/.test(b)))
        p.push(`${at}.executor.required_bins: "${b}" không phải tên lệnh / đường dẫn tuyệt đối`);
    const fmt = e.output?.format ?? 'text';
    const executorOf = (kind: ExecutorKind): ExecutorConfig => ({
      kind,
      bin: bin!,
      model: str(e.model),
      home: str(e.home),
      timeoutMin,
      maxBudgetUsd: budget,
      maxTurns,
      light,
      extraArgs: strList(e.extra_args) ?? [],
      requiredBins,
      args,
      resumeArgs,
      outputFormat: fmt,
    });
    if (fmt !== 'text' && fmt !== 'json') p.push(`${at}.executor.output.format là text hoặc json`);
    if (code) seenCodes.add(code);
    if (bot) seenBots.add(normalizeBot(bot));
    const executor = isExecutorKind(kind) && bin ? executorOf(kind) : undefined;
    if (executor)
      for (const problem of adapters[executor.kind].configProblems?.(executor) ?? [])
        p.push(`${at}.executor.${problem}`);
    if (a?.base_branch !== undefined && a?.base_branch !== null)
      p.push(
        `${at}.base_branch không còn dùng — khai ở từng mục ${at}.projects[].base_branch (bỏ trống = runner.base_branch)`,
      );
    const projects: ProjectWorkspace[] = [];
    const seenProjects = new Set<string>();
    projectList.forEach((x: any, j: number) => {
      const pt = `${at}.projects[${j}]`;
      const projectCode = str(x?.project)?.toUpperCase();
      if (!projectCode || !PROJECT_CODE.test(projectCode))
        p.push(`${pt}.project bắt buộc — mã dự án trên OfficeHub (vd TEST, WEB-2026)`);
      else if (seenProjects.has(projectCode)) p.push(`${pt}.project ${projectCode} bị trùng trong cùng agent`);
      else seenProjects.add(projectCode);
      const repos = parseRepos(x, pt);
      const projectBase = str(x?.base_branch);
      if (x?.base_branch !== undefined && !(projectBase && BRANCH_NAME.test(projectBase)))
        p.push(`${pt}.base_branch phải là tên nhánh (vd main, developer, release/2.0)`);
      const own = x?.workspace === undefined || x?.workspace === null ? workspace : parseWorkspace(x.workspace, pt);
      if (own.mode === 'none')
        p.push(`${pt}.workspace.mode none không dùng trong projects (dự án không repo thì không khai)`);
      if (
        (own.mode === 'in_place' || own.mode === 'review') &&
        repos &&
        repos.length > 1 &&
        new Set(repos.map((r) => dirname(r.path))).size > 1
      )
        p.push(
          `${pt}.repos: workspace ${own.mode} cần mọi repo nằm chung một thư mục cha (vd /srv/agents/NV120/shop/{be,fe,app})`,
        );
      if (projectCode && repos)
        projects.push({
          projectCode,
          repos,
          baseBranch: projectBase ?? defaultBase,
          workspace: own,
        });
    });
    if (code && bot && tgToken && token && executor)
      agents.push({
        employeeCode: code,
        telegramBot: normalizeBot(bot),
        telegramToken: tgToken,
        token,
        envFile,
        workspace,
        projects,
        executor,
      });
  });
  const places = agents.flatMap((a) =>
    agentWorkspaces(a)
      .filter((w) => w.workspace.mode !== 'none')
      .map((w) => ({ w, who: w.projectCode ? `${a.employeeCode} (dự án ${w.projectCode})` : a.employeeCode })),
  );
  for (const x of places.filter((y) => y.w.workspace.mode === 'in_place' || y.w.workspace.mode === 'review'))
    for (const r of x.w.repos)
      if (places.some((y) => y !== x && y.w.repos.some((o) => o.path === r.path)))
        p.push(`${x.who}: workspace ${x.w.workspace.mode} nhưng repo ${r.path} bị agent / dự án khác dùng chung`);
  if (p.length) throw new ConfigError(p);
  return {
    mcpUrl: mcpUrl!,
    telegramApiUrl: (str(tg.api_url) ?? 'https://api.telegram.org').replace(/\/$/, ''),
    groupChatId: groupChatId!,
    dataDir: resolve(dataDir!),
    worktreesDir: resolve(worktreesDir!),
    maxParallel,
    baseBranch: defaultBase,
    gitBin: gitBin ?? 'git',
    logFormat,
    activityStream,
    startupCatchup,
    cleanup,
    mcpCodeMode,
    agents,
  };
}

function parseCodeMode(raw: unknown, p: string[]): CodeModeKind[] {
  if (raw === undefined || raw === null) return [];
  const bad = () =>
    p.push(`runner.mcp_codemode là danh sách loại phiên: ${CODE_MODE_KINDS.join(', ')} (vd [chat, meeting])`);
  if (!Array.isArray(raw)) {
    bad();
    return [];
  }
  const kinds = raw.map((x) => String(x).trim().toLowerCase());
  if (kinds.some((k) => !(CODE_MODE_KINDS as readonly string[]).includes(k))) bad();
  return [...new Set(kinds.filter((k): k is CodeModeKind => (CODE_MODE_KINDS as readonly string[]).includes(k)))];
}

function parseCleanup(raw: unknown, p: string[]): CleanupConfig {
  const c = (raw ?? {}) as Record<string, unknown>;
  if (raw !== undefined && (typeof raw !== 'object' || raw === null))
    p.push('runner.cleanup phải là một mục (enabled, after_done_hours…)');
  if (c.enabled !== undefined && typeof c.enabled !== 'boolean') p.push('runner.cleanup.enabled là true hoặc false');
  const field = (key: string, fallback: number, min: number, max: number) => {
    const v = c[key];
    if (v === undefined) return fallback;
    if (typeof v !== 'number' || !Number.isFinite(v) || v < min || v > max) {
      p.push(`runner.cleanup.${key} là số từ ${min} đến ${max}`);
      return fallback;
    }
    return v;
  };
  return {
    enabled: c.enabled !== false,
    afterDoneHours: field('after_done_hours', 24, 0, 24 * 90),
    staleDays: field('stale_days', 30, 1, 365),
    logsKeepDays: field('logs_keep_days', 14, 1, 365),
  };
}

export function lightExecutor(e: ExecutorConfig): ExecutorConfig {
  const { light, ...base } = e;
  if (!light) return base;
  return {
    ...base,
    model: light.model ?? e.model,
    maxBudgetUsd: light.maxBudgetUsd ?? e.maxBudgetUsd,
    maxTurns: light.maxTurns ?? e.maxTurns,
  };
}

export function loadConfig(path: string): { config: RunnerConfig; warnings: string[] } {
  if (!existsSync(path)) throw new ConfigError([`Không thấy file cấu hình ${path}`]);
  const warnings: string[] = [];
  if (process.platform !== 'win32' && (statSync(path).mode & 0o077) !== 0)
    warnings.push(`${path} đang cho nhóm / người khác đọc — nên chmod 600 (file có token)`);
  return { config: parseConfig(Bun.YAML.parse(readFileSync(path, 'utf8'))), warnings };
}

export function readEnvFile(path: string): Record<string, string> {
  const env: Record<string, string> = {};
  for (const line of readFileSync(path, 'utf8').split(/\r?\n/)) {
    const t = line.trim();
    if (!t || t.startsWith('#')) continue;
    const i = t.indexOf('=');
    if (i <= 0) continue;
    let v = t.slice(i + 1).trim();
    if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) v = v.slice(1, -1);
    env[t.slice(0, i).trim()] = v;
  }
  return env;
}
