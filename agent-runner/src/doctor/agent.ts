import { existsSync, mkdtempSync, readdirSync, realpathSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, isAbsolute, join } from 'node:path';
import {
  type AgentConfig,
  type CodeModeKind,
  agentWorkspaces,
  defaultWorkspace,
  isInside,
  lightExecutor,
  multiRepo,
  type ProjectRepo,
  type ProjectWorkspace,
  type RunnerConfig,
  repoBaseBranches,
} from '../config';
import { projectFilesAbove, workDir } from '../core/paths';
import { adapters } from '../executor/run';
import { errText } from '../log';
import type { OfficeHubClient } from '../hub/client';
import type { TelegramClient } from '../telegram';
import {
  buildProjectPlugins,
  type Git,
  installHooks,
  mainBranchWarning,
  pluginNames,
  removeHooks,
  sh,
} from '../workspace';
import { CheckFailed, type DoctorProgress, type Finding, Report } from './finding';
import { checkModel } from './model';

export interface DoctorContext {
  config: RunnerConfig;
  agent: AgentConfig;
  env: Record<string, string>;
  git: Git;
  hub: OfficeHubClient;
  tg: TelegramClient;
}

export interface DoctorOptions {
  telegram: boolean;
  modelCheck: boolean;
  progress?: DoctorProgress;
}

export interface Diagnosis {
  findings: Finding[];
  problem?: string;
  employeeId?: string;
  employeeName?: string;
  model?: string;
}

export async function diagnoseAgent(c: DoctorContext, o: DoctorOptions): Promise<Diagnosis> {
  const report = new Report(c.agent.employeeCode, o.progress);
  const result: Diagnosis = { findings: report.findings };
  const probe = { env: c.env, cwd: c.config.dataDir, enabled: o.modelCheck };
  const { executor } = c.agent;
  try {
    report.step(`kiểm tra CLI ${executor.kind} (${executor.bin} --version)`);
    await checkCli(c, report);
    report.step('kiểm tra token AI với OfficeHub (get_my_profile)');
    const me = await checkToken(c, report);
    result.employeeId = me.id;
    result.employeeName = me.fullName;
    if (c.config.mcpCodeMode.length) {
      report.step(`kiểm tra MCP Code Mode (tools/list ?codemode=1) cho phiên ${c.config.mcpCodeMode.join(', ')}`);
      await checkCodeMode(c, report);
    }
    if (c.agent.projects.length) {
      report.step(`đổi mã dự án → id (get_project): ${c.agent.projects.map((p) => p.projectCode).join(', ')}`);
      await resolveProjects(c, report);
    }
    if (defaultWorkspace(c.agent)) {
      report.step('kiểm tra workspace none (thư mục chạy)');
      checkNoneWorkspace(c, report);
    } else {
      await checkProjectWorkspaces(c, report);
      if (c.agent.projects.every((p) => p.problem))
        throw new CheckFailed('không dự án nào trong projects chạy được — xem các dòng ⚠ (dự án …) ở trên');
      await checkProjectPlugins(c, report);
    }
    if (c.agent.envFile && !existsSync(c.agent.envFile))
      throw new CheckFailed(`không thấy env_file ${c.agent.envFile}`);
    if (o.telegram) {
      report.step(`kiểm tra bot Telegram ${c.agent.telegramBot} (getMe)`);
      await checkTelegram(c, report);
    }
    const prRepo = agentWorkspaces(c.agent).find((w) => w.workspace.mode === 'worktree' && !w.problem)?.repos[0]?.path;
    if (prRepo) {
      report.step('kiểm tra gh (gh auth status)');
      await checkGh(c, report, prRepo);
    }
    if (executor.requiredBins.length) {
      report.step(`kiểm tra lệnh cần có: ${executor.requiredBins.join(', ')}`);
      checkRequiredBins(c, report);
    }
    report.step(modelStep(o.modelCheck, executor.model));
    result.model = await checkModel({ ...probe, exec: executor }, report);
    const light = executor.light?.model;
    if (light && light !== executor.model) {
      report.step(modelStep(o.modelCheck, light, 'chat / họp'));
      await checkModel({ ...probe, exec: lightExecutor(executor), scope: 'chat / họp' }, report);
    }
  } catch (e) {
    result.problem = errText(e);
    report.fail(result.problem);
  }
  return result;
}

function modelStep(enabled: boolean, model: string | undefined, scope?: string): string {
  const what = `model ${scope ? `${scope} ` : ''}${model ?? 'mặc định của CLI'}`;
  return enabled ? `chạy thử ${what} — có thể mất tới 2 phút` : `kiểm tra ${what} (không chạy thử)`;
}

export function gitUnavailable(agent: string, error: string): Diagnosis {
  return { findings: [{ level: 'fail', agent, text: error }], problem: error };
}

async function checkCli(c: DoctorContext, report: Report) {
  const exec = c.agent.executor;
  if (!existsSync(exec.bin)) throw new CheckFailed(`không thấy CLI ${exec.bin}`);
  const version = await sh([exec.bin, '--version'], '/', c.env);
  if (version.code !== 0) throw new CheckFailed(`${exec.bin} --version lỗi: ${version.err || version.out}`);
  const model = exec.model ? `model cấu hình ${exec.model}` : 'model: mặc định của CLI (không cấu hình)';
  report.ok(`CLI ${exec.kind} ${exec.bin} — ${version.out.split('\n')[0]} · ${model}`);
  for (const warning of adapters[exec.kind].homeWarnings?.(exec, c.env.HOME!) ?? []) report.warn(warning);
}

async function checkToken(c: DoctorContext, report: Report): Promise<{ id: string; fullName: string }> {
  const me = await c.hub.me();
  if (me.code !== c.agent.employeeCode)
    throw new CheckFailed(`token thuộc nhân viên ${me.code}, không phải ${c.agent.employeeCode}`);
  report.ok(`token AI đúng nhân viên (${me.fullName})`);
  return me;
}

export async function checkCodeMode(c: Pick<DoctorContext, 'config' | 'hub'>, report: Report) {
  const missing: CodeModeKind[] = [];
  for (const kind of c.config.mcpCodeMode) {
    const names = await c.hub.toolNames({ profile: kind, codemode: '1' });
    if (!names.includes('execute') || !names.includes('search_tools')) missing.push(kind);
  }
  if (!missing.length) {
    report.ok(`máy chủ MCP có Code Mode (${c.config.mcpCodeMode.join(', ')})`);
    return;
  }
  const kept = c.config.mcpCodeMode.filter((k) => !missing.includes(k));
  c.config.mcpCodeMode.splice(0, c.config.mcpCodeMode.length, ...kept);
  report.warn(
    `máy chủ MCP chưa có Code Mode (tools/list ?codemode=1 không có execute / search_tools) — tạm tắt Code Mode cho phiên ${missing.join(', ')}, chạy như cũ; deploy bản OfficeHub.Mcp có TEST-272 rồi chạy lại doctor / khởi động lại runner`,
  );
}

function checkNoneWorkspace(c: DoctorContext, report: Report) {
  const work = workDir(c.config.dataDir, c.agent.employeeCode, 'x');
  if (c.agent.workspace.builtinTools) {
    report.warn(
      `workspace none + builtin_tools — không repo nhưng CLI CHẠY ĐƯỢC LỆNH / đọc ghi file trong ${dirname(work)} (quyền của user chạy agent); ` +
        'chỉ cấp khoá / token (ssh, gh) thật cần cho việc của bot này',
    );
  } else report.ok(`workspace none — không repo / git / PR; CLI chạy trong ${dirname(work)}, chỉ tool MCP`);
  if (!c.agent.workspace.builtinTools && !adapters[c.agent.executor.kind].caps.toolRestriction)
    report.warn(
      `adapter ${c.agent.executor.kind} — runner không tắt được công cụ có sẵn của CLI (chạy lệnh, đọc / ghi file); CLI phải tự giới hạn`,
    );
  const above = projectFilesAbove(work);
  if (above.length)
    report.warn(
      `thư mục chạy nằm dưới ${above.join(', ')} — CLI có thể nạp hướng dẫn / repo đó; đặt runner.data_dir ra ngoài mọi repo`,
    );
}

const projectScope = (p: ProjectWorkspace) => `dự án ${p.projectCode}`;

async function resolveProjects(c: DoctorContext, report: Report) {
  for (const p of c.agent.projects) {
    p.projectId = undefined;
    p.problem = undefined;
    try {
      const found = (await c.hub.getProject(p.projectCode))?.project;
      if (!found?.id || String(found.code ?? '').toUpperCase() !== p.projectCode)
        throw new CheckFailed('OfficeHub không trả dự án có mã này');
      if (found.canWork === false) throw new CheckFailed('agent không phải thành viên được làm việc của dự án');
      p.projectId = found.id;
      report.ok(`mã dự án → id ${found.id}`, projectScope(p));
    } catch (e) {
      disableProject(p, report, `không dùng được mã dự án trên OfficeHub: ${errText(e).slice(0, 200)}`);
    }
  }
}

async function checkProjectWorkspaces(c: DoctorContext, report: Report) {
  for (const p of c.agent.projects) {
    if (p.problem) continue;
    if (multiRepo(p) && (p.workspace.mode === 'in_place' || p.workspace.mode === 'review'))
      try {
        await checkInPlaceParent(c, report, p);
      } catch (e) {
        disableProject(p, report, errText(e));
        continue;
      }
    for (const repo of p.repos) {
      const scope = repoScope(p, repo);
      report.step(`kiểm tra ${scope} (workspace ${p.workspace.mode}): repo ${repo.path}, danh tính git, hook, nhánh`);
      try {
        await checkRepoWorkspace(c, report, p, repo.path, scope);
      } catch (e) {
        disableProject(p, report, errText(e), scope);
        break;
      }
    }
  }
}

async function checkProjectPlugins(c: DoctorContext, report: Report) {
  if (!adapters[c.agent.executor.kind]?.caps.plugins) return;
  for (const p of c.agent.projects) {
    if (p.problem) continue;
    const scope = projectScope(p);
    if (!p.workspace.projectSkills) {
      report.ok('workspace.project_skills: false — không nạp skill / subagent của dự án', scope);
      continue;
    }
    report.step(`đọc skill / subagent dự án ${p.projectCode} ở origin/${p.baseBranch}`);
    const tmp = mkdtempSync(join(tmpdir(), 'runner-plugins-'));
    try {
      const built = await buildProjectPlugins(c.git, p, tmp);
      for (const x of built.skipped) report.warn(`repo ${x.repo}: không nạp skill dự án — ${x.reason}`, scope);
      for (const pl of built.plugins) {
        const parts = [
          ['skill', pluginNames(pl, 'skills')],
          ['subagent', pluginNames(pl, 'agents')],
          ['lệnh', pluginNames(pl, 'commands')],
        ] as const;
        const text = parts
          .filter(([, names]) => names.length)
          .map(([label, names]) => `${label} (${names.length}): ${names.join(', ')}`)
          .join(' · ');
        report.ok(`nạp từ ${pl.ref} của repo ${pl.name} — ${text || 'thư mục rỗng'}`, scope);
      }
    } finally {
      rmSync(tmp, { recursive: true, force: true });
    }
  }
}

const repoScope = (p: ProjectWorkspace, repo: ProjectRepo) =>
  multiRepo(p) ? `${projectScope(p)} · ${repo.name}` : projectScope(p);

function disableProject(p: ProjectWorkspace, report: Report, problem: string, scope = projectScope(p)) {
  p.problem = multiRepo(p) && scope !== projectScope(p) ? `repo ${scope.split(' · ').pop()}: ${problem}` : problem;
  report.warn(`${problem} — dự án TẮT trên máy này (việc của dự án không chạy)`, scope);
}

async function checkRepoWorkspace(
  c: DoctorContext,
  base: Report,
  agent: ProjectWorkspace,
  repo: string,
  scope: string,
) {
  const { git, config } = c;
  const report = {
    ok: (text: string) => base.ok(text, scope),
    warn: (text: string) => base.warn(text, scope),
  };
  const inPlace = agent.workspace.mode === 'in_place';
  const review = agent.workspace.mode === 'review';
  const origin = await git.run(repo, 'remote', 'get-url', 'origin');
  if (origin.code !== 0) throw new CheckFailed(`${repo} không phải git repo có remote origin`);
  if (review) await checkReviewDir(git, agent, repo, report);
  if (!inPlace) {
    const base = await git.run(repo, 'ls-remote', '--exit-code', '--heads', 'origin', agent.baseBranch);
    if (base.code === 2)
      throw new CheckFailed(
        `origin không có nhánh ${agent.baseBranch} (base_branch) — sửa base_branch hoặc tạo nhánh trên origin`,
      );
    if (base.code !== 0)
      report.warn(`không hỏi được origin để kiểm nhánh gốc ${agent.baseBranch}: ${base.err.slice(0, 200)}`);
    else if (review)
      report.ok(`nhánh gốc ${agent.baseBranch}: không có hash trong bình luận thì review ở origin/${agent.baseBranch}`);
    else
      report.ok(
        `nhánh gốc ${agent.baseBranch}: nhánh việc tách từ origin/${agent.baseBranch}, PR merge vào ${agent.baseBranch}`,
      );
  }
  if (review) {
    for (const warning of await installHooks(git, repo, repoBaseBranches(config, repo))) report.warn(warning);
    report.ok(`repo ${repo}, hook pre-push (phiên review chặn mọi push) đã cài`);
    return;
  }
  const who = await git.identity(repo);
  if (!who)
    throw new CheckFailed(
      `chưa có git user.name / user.email (HOME ${c.env.HOME}) — commit sẽ lỗi; runner không tự đặt danh tính`,
    );
  report.ok(`commit đứng tên ${who.name} <${who.email}> (tài khoản git của máy), trailer Agent / Task`);
  for (const dir of [config.worktreesDir, config.dataDir].filter((d) => isInside(d, repo))) {
    const ignored = await git.run(repo, 'check-ignore', '-q', join(dir, 'x'));
    if (ignored.code !== 0)
      throw new CheckFailed(`${dir} nằm trong repo nhưng chưa có trong .gitignore — thêm vào trước khi chạy`);
  }
  if (inPlace) {
    const removed = await removeHooks(git, repo);
    const note = removed.length ? ` — đã gỡ hook của runner: ${removed.join(', ')}` : '';
    report.ok(`repo ${repo}, mode in_place không dùng hook${note}`);
  } else {
    for (const warning of await installHooks(git, repo, repoBaseBranches(config, repo))) report.warn(warning);
    report.ok(`repo ${repo}, hook pre-push (chặn main / force push / agent-runner/) + commit-msg (trailer) đã cài`);
  }
  const onMain = await mainBranchWarning(git, agent, repo);
  if (onMain) report.warn(onMain);
  if (inPlace) await checkInPlace(git, agent, repo, report);
}

async function checkReviewDir(git: Git, agent: ProjectWorkspace, repo: string, report: Pick<Report, 'ok' | 'warn'>) {
  const top = await git.run(repo, 'rev-parse', '--show-toplevel');
  if (top.code !== 0 || realpathSync(top.out) !== realpathSync(repo))
    throw new CheckFailed(
      `${repo} không phải thư mục gốc của repo git — workspace review cần đường dẫn tới gốc bản clone`,
    );
  let own = false;
  try {
    own = statSync(join(repo, '.git')).isDirectory();
  } catch {}
  if (!own)
    throw new CheckFailed(
      `${repo} là git worktree (dùng chung kho git với repo khác) — workspace review cần bản clone riêng (git clone <origin> <thư mục>)`,
    );
  const envFiles = rootEnvFiles(repo);
  if (envFiles.length && !agent.workspace.allowEnvFiles)
    throw new CheckFailed(
      `workspace review nhưng repo có ${envFiles.join(', ')} — CLI đọc được file này (hoặc workspace.allow_env_files: true)`,
    );
  if (envFiles.length) report.warn(`repo có ${envFiles.join(', ')} và CLI đọc được (allow_env_files)`);
  report.ok(
    'workspace review — thư mục dùng lại cho mọi việc: trước mỗi phiên theo dõi runner fetch, reset --hard, clean (giữ node_modules / bin / obj / .env*) rồi checkout commit cần xem; KHÔNG làm việc khác trong thư mục này',
  );
}

async function checkInPlaceParent(c: DoctorContext, base: Report, p: ProjectWorkspace) {
  const parent = dirname(p.repos[0]!.path);
  const inside = await c.git.run(parent, 'rev-parse', '--show-toplevel');
  if (inside.code === 0)
    throw new CheckFailed(
      `thư mục cha ${parent} của các repo nằm trong repo git ${inside.out} — CLI chạy ở thư mục này; đặt các repo dưới một thư mục thường`,
    );
  const envFiles = rootEnvFiles(parent);
  if (envFiles.length && !p.workspace.allowEnvFiles)
    throw new CheckFailed(
      `workspace ${p.workspace.mode} nhưng thư mục cha ${parent} có ${envFiles.join(', ')} — CLI đọc được file này (hoặc workspace.allow_env_files: true)`,
    );
  if (envFiles.length)
    base.warn(`thư mục cha có ${envFiles.join(', ')} và CLI đọc được (allow_env_files)`, projectScope(p));
  base.ok(`workspace ${p.workspace.mode} nhiều repo — CLI chạy ở thư mục cha ${parent}`, projectScope(p));
}

const rootEnvFiles = (repo: string) =>
  readdirSync(repo).filter((f) => f === '.env' || (f.startsWith('.env.') && !/\.(example|sample|template)$/.test(f)));

async function checkInPlace(git: Git, agent: ProjectWorkspace, repo: string, report: Pick<Report, 'ok' | 'warn'>) {
  const envFiles = rootEnvFiles(repo);
  if (envFiles.length && !agent.workspace.allowEnvFiles)
    throw new CheckFailed(
      `workspace in_place nhưng repo có ${envFiles.join(', ')} — CLI đọc được file này; dùng bản clone riêng không có .env (hoặc workspace.allow_env_files: true)`,
    );
  if (envFiles.length) report.warn(`repo có ${envFiles.join(', ')} và CLI đọc được (allow_env_files)`);
  const branch = (await git.run(repo, 'symbolic-ref', '--short', '-q', 'HEAD')).out;
  const dirty = (await git.run(repo, 'status', '--porcelain')).out;
  report.ok(
    `workspace in_place — commit thẳng vào nhánh đang checkout rồi runner push nhánh đó lên origin, KHÔNG PR (hiện: ${branch || 'detached HEAD'})`,
  );
  const onBase = [agent.baseBranch, 'main', 'master'].includes(branch);
  if (!branch || (!agent.workspace.allowBaseBranch && onBase))
    report.warn('nhánh hiện tại không dùng được cho in_place — việc sẽ bị từ chối cho tới khi chuyển nhánh');
  if (dirty) report.warn('repo đang có thay đổi chưa commit — việc sẽ bị từ chối cho tới khi sạch');
}

async function checkTelegram(c: DoctorContext, report: Report) {
  const bot = await c.tg.getMe();
  if (`@${bot.username.toLowerCase()}` !== c.agent.telegramBot)
    throw new CheckFailed(`telegram_token là của @${bot.username}, không phải ${c.agent.telegramBot}`);
  report.ok(`bot Telegram ${c.agent.telegramBot}`);
}

function checkRequiredBins(c: DoctorContext, report: Report) {
  const bins = c.agent.executor.requiredBins;
  const missing = bins.filter((b) => (isAbsolute(b) ? !existsSync(b) : !Bun.which(b, { PATH: c.env.PATH ?? '' })));
  if (missing.length)
    throw new CheckFailed(
      `thiếu lệnh ${missing.join(', ')} trong PATH của agent (executor.required_bins) — cài hoặc sửa PATH`,
    );
  report.ok(`có đủ lệnh: ${bins.join(', ')}`);
}

async function checkGh(c: DoctorContext, report: Report, repo: string) {
  const gh = await sh(['gh', 'auth', 'status'], repo, c.env).catch(() => ({
    code: 1,
    out: '',
    err: 'không có gh',
  }));
  if (gh.code === 0) report.ok('gh đã đăng nhập');
  else report.warn(`gh chưa sẵn sàng (${(gh.err || gh.out).split('\n')[0]}) — sẽ không tạo được PR`);
}
