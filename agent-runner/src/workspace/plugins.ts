import { existsSync, mkdirSync, readdirSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { ProjectWorkspace } from '../config';
import { type Git, sh } from './git';

/**
 * Skill / subagent RIÊNG của từng dự án cho phiên claude (TEST-288). Runner chạy CLI với `--setting-sources user` (không nạp `.claude/` của repo:
 * settings.json có hook / luật "hỏi", bot tự sửa được) → mỗi job dựng một plugin cho mỗi repo của dự án từ `.claude/skills` + `.claude/agents`
 * (+ `.claude/commands` nếu bật) ở NHÁNH GỐC TRÊN ORIGIN (`git archive origin/<base>`) — không lấy thư mục bot đang sửa (skill / agent khai được
 * `hooks`). Plugin chỉ có `plugin.json` do runner ghi + các thư mục đó; không bao giờ chép hooks / `.mcp.json` của repo. CLI gắn tiền tố
 * `<tên repo>:` (vd `office_game:wiki-docs`) → dự án / repo khác nhau không đè nhau.
 */
export interface ProjectPlugin {
  /** Tên plugin = tên repo trong cấu hình (tiền tố của skill / agent). */
  name: string;
  /** Thư mục plugin (truyền `--plugin-dir`). */
  dir: string;
  /** Ref đã lấy, vd `origin/main`. */
  ref: string;
  skills: string[];
  agents: string[];
  commands: string[];
}

/** Kết quả dựng plugin cho các repo của một dự án: plugin dựng được + lý do bỏ qua từng repo (không có gì để nạp / lỗi git). */
export interface ProjectPlugins {
  plugins: ProjectPlugin[];
  skipped: { repo: string; reason: string }[];
}

const KINDS = ['skills', 'agents', 'commands'] as const;
type Kind = (typeof KINDS)[number];

/** Tên mục trong một thư mục plugin: skills = thư mục con có SKILL.md; agents / commands = file `.md` (bỏ đuôi). */
function entries(dir: string, kind: Kind): string[] {
  if (!existsSync(dir)) return [];
  const all = readdirSync(dir, { withFileTypes: true });
  const names =
    kind === 'skills'
      ? all.filter((e) => e.isDirectory() && existsSync(join(dir, e.name, 'SKILL.md'))).map((e) => e.name)
      : all.filter((e) => e.isFile() && e.name.endsWith('.md')).map((e) => e.name.slice(0, -3));
  return names.sort();
}

/**
 * Dựng plugin của MỘT repo vào `<root>/<name>/`. Repo không có thư mục nào trong `.claude/` cần lấy → trả lý do (không phải lỗi).
 * Lỗi git (chưa có `origin/<base>`, archive hỏng) → ném.
 */
export async function buildRepoPlugin(
  git: Git,
  repo: { name: string; path: string },
  baseBranch: string,
  root: string,
  withCommands: boolean,
): Promise<ProjectPlugin | string> {
  const ref = `origin/${baseBranch}`;
  const kinds: Kind[] = withCommands ? [...KINDS] : ['skills', 'agents'];
  const listed = await git.run(repo.path, 'ls-tree', '-d', '--name-only', ref, ...kinds.map((k) => `.claude/${k}`));
  if (listed.code !== 0) throw new Error(`không đọc được ${ref}: ${(listed.err || listed.out).slice(0, 200)}`);
  const present = kinds.filter((k) => listed.out.split('\n').includes(`.claude/${k}`));
  if (!present.length) return `${ref} không có .claude/${kinds.join(' | ')}`;

  const dir = join(root, repo.name);
  const staging = join(root, `.${repo.name}.tmp`);
  rmSync(dir, { recursive: true, force: true });
  rmSync(staging, { recursive: true, force: true });
  mkdirSync(staging, { recursive: true });
  try {
    const tar = join(staging, 'src.tar');
    await git.out(repo.path, 'archive', '--format=tar', '-o', tar, ref, '--', ...present.map((k) => `.claude/${k}`));
    const x = await sh(['tar', '-xf', tar, '-C', staging], staging);
    if (x.code !== 0) throw new Error(`giải nén ${ref} lỗi: ${(x.err || x.out).slice(0, 200)}`);
    mkdirSync(join(dir, '.claude-plugin'), { recursive: true });
    for (const k of present) renameSync(join(staging, '.claude', k), join(dir, k));
  } finally {
    rmSync(staging, { recursive: true, force: true });
  }
  writeFileSync(
    join(dir, '.claude-plugin', 'plugin.json'),
    JSON.stringify(
      {
        name: repo.name,
        version: '0.0.0',
        description: `Skill / subagent của repo ${repo.name} (${ref}) — agent-runner dựng theo job`,
      },
      null,
      2,
    ),
  );
  return {
    name: repo.name,
    dir,
    ref,
    skills: entries(join(dir, 'skills'), 'skills'),
    agents: entries(join(dir, 'agents'), 'agents'),
    commands: entries(join(dir, 'commands'), 'commands'),
  };
}

/** Dựng plugin cho mọi repo của dự án vào `root` (thư mục của job). Một repo lỗi không chặn repo khác — ghi vào `skipped`. */
export async function buildProjectPlugins(git: Git, place: ProjectWorkspace, root: string): Promise<ProjectPlugins> {
  const result: ProjectPlugins = { plugins: [], skipped: [] };
  for (const repo of place.repos) {
    try {
      const r = await buildRepoPlugin(git, repo, place.baseBranch, root, place.workspace.projectCommands);
      if (typeof r === 'string') result.skipped.push({ repo: repo.name, reason: r });
      else result.plugins.push(r);
    } catch (e) {
      result.skipped.push({ repo: repo.name, reason: e instanceof Error ? e.message : String(e) });
    }
  }
  return result;
}

/** Tên có tiền tố như CLI hiển thị (`office_game:wiki-docs`). */
export const pluginNames = (p: ProjectPlugin, kind: Kind) => p[kind].map((n) => `${p.name}:${n}`);
