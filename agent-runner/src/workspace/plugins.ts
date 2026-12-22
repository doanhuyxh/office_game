import { existsSync, mkdirSync, readdirSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { ProjectWorkspace } from '../config';
import { type Git, sh } from './git';

export interface ProjectPlugin {
  name: string;
  dir: string;
  ref: string;
  skills: string[];
  agents: string[];
  commands: string[];
}

export interface ProjectPlugins {
  plugins: ProjectPlugin[];
  skipped: { repo: string; reason: string }[];
}

const KINDS = ['skills', 'agents', 'commands'] as const;
type Kind = (typeof KINDS)[number];

function entries(dir: string, kind: Kind): string[] {
  if (!existsSync(dir)) return [];
  const all = readdirSync(dir, { withFileTypes: true });
  const names =
    kind === 'skills'
      ? all.filter((e) => e.isDirectory() && existsSync(join(dir, e.name, 'SKILL.md'))).map((e) => e.name)
      : all.filter((e) => e.isFile() && e.name.endsWith('.md')).map((e) => e.name.slice(0, -3));
  return names.sort();
}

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

export const pluginNames = (p: ProjectPlugin, kind: Kind) => p[kind].map((n) => `${p.name}:${n}`);
