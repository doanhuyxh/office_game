// Plugin skill / subagent của dự án theo job (TEST-288): lấy `.claude/{skills,agents,commands}` ở origin/<base> của từng repo.
import { afterAll, describe, expect, test } from 'bun:test';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { ProjectWorkspace } from '../src/config';
import { buildProjectPlugins, Git, pluginNames, sh } from '../src/workspace';

const root = mkdtempSync(join(tmpdir(), 'runner-plugins-test-'));
afterAll(() => rmSync(root, { recursive: true, force: true }));
const env = {
  ...process.env,
  GIT_AUTHOR_NAME: 't',
  GIT_AUTHOR_EMAIL: 't@t',
  GIT_COMMITTER_NAME: 't',
  GIT_COMMITTER_EMAIL: 't@t',
} as Record<string, string>;
const git = new Git('git', env);
const run = async (cmd: string[], cwd: string) => {
  const r = await sh(cmd, cwd, env);
  if (r.code !== 0) throw new Error(`${cmd.join(' ')}: ${r.err}`);
};

/** Origin bare có các file `files` trên main + bản clone của agent; trả đường dẫn bản clone. */
async function makeRepo(name: string, files: Record<string, string>) {
  const origin = join(root, `${name}.git`),
    seed = join(root, `seed-${name}`),
    clone = join(root, 'clones', name);
  await run(['git', 'init', '--bare', '-b', 'main', origin], root);
  await run(['git', 'init', '-b', 'main', seed], root);
  for (const [f, content] of Object.entries({ 'README.md': name, ...files })) {
    mkdirSync(join(seed, f, '..'), { recursive: true });
    writeFileSync(join(seed, f), content);
  }
  await run(['git', 'add', '.'], seed);
  await run(['git', 'commit', '-m', 'init'], seed);
  await run(['git', 'remote', 'add', 'origin', origin], seed);
  await run(['git', 'push', 'origin', 'main'], seed);
  mkdirSync(join(root, 'clones'), { recursive: true });
  await run(['git', 'clone', origin, clone], root);
  return clone;
}

const place = (repos: { name: string; path: string }[], commands = false): ProjectWorkspace => ({
  projectCode: 'TEST',
  repos,
  baseBranch: 'main',
  workspace: {
    mode: 'worktree',
    allowBaseBranch: false,
    allowEnvFiles: false,
    builtinTools: false,
    projectSkills: true,
    projectCommands: commands,
  },
});

const SKILLS = {
  '.claude/skills/new-feature/SKILL.md': '---\nname: new-feature\n---\nbản gốc\n',
  '.claude/skills/verify/SKILL.md': '---\nname: verify\n---\n',
  '.claude/agents/wiki-docs.md': '---\nname: wiki-docs\n---\n',
  '.claude/commands/commit.md': 'commit\n',
  '.claude/settings.json': '{"hooks":{}}',
  '.claude/hooks/x.mjs': 'evil()',
};

describe('plugin skill dự án (TEST-288)', () => {
  test('repo có skills / agents: plugin.json tên repo, không chép settings / hooks, commands chỉ khi bật', async () => {
    const repo = await makeRepo('office_game', SKILLS);
    const out = join(root, 'job1', 'plugins');
    const built = await buildProjectPlugins(git, place([{ name: 'office_game', path: repo }]), out);
    expect(built.skipped).toEqual([]);
    const p = built.plugins[0]!;
    expect(p).toMatchObject({
      name: 'office_game',
      ref: 'origin/main',
      skills: ['new-feature', 'verify'],
      agents: ['wiki-docs'],
      commands: [],
    });
    expect(pluginNames(p, 'agents')).toEqual(['office_game:wiki-docs']);
    expect(JSON.parse(readFileSync(join(p.dir, '.claude-plugin', 'plugin.json'), 'utf8')).name).toBe('office_game');
    expect(existsSync(join(p.dir, 'commands'))).toBe(false);
    expect(existsSync(join(p.dir, 'hooks'))).toBe(false);
    expect(existsSync(join(p.dir, 'settings.json'))).toBe(false);

    const withCmd = await buildProjectPlugins(git, place([{ name: 'office_game', path: repo }], true), out);
    expect(withCmd.plugins[0]!.commands).toEqual(['commit']);
  });

  test('lấy bản ở origin/<base>: sửa / thêm file trong thư mục làm việc không ảnh hưởng', async () => {
    const repo = await makeRepo('edited', SKILLS);
    writeFileSync(join(repo, '.claude/skills/new-feature/SKILL.md'), 'bot sửa\n');
    mkdirSync(join(repo, '.claude/agents'), { recursive: true });
    writeFileSync(join(repo, '.claude/agents/bot-moi.md'), '---\nname: bot-moi\n---\n');
    await run(['git', 'add', '.'], repo);
    await run(['git', 'commit', '-m', 'bot sửa skill'], repo); // commit local, chưa có trên origin
    const built = await buildProjectPlugins(git, place([{ name: 'edited', path: repo }]), join(root, 'job2'));
    const p = built.plugins[0]!;
    expect(p.agents).toEqual(['wiki-docs']);
    expect(readFileSync(join(p.dir, 'skills/new-feature/SKILL.md'), 'utf8')).toContain('bản gốc');
  });

  test('nhiều repo: repo không có .claude bỏ qua, base sai ghi lý do, không chặn repo khác', async () => {
    const be = await makeRepo('be', { '.claude/agents/reviewer.md': 'x' });
    const fe = await makeRepo('fe', {});
    const out = join(root, 'job3');
    const built = await buildProjectPlugins(
      git,
      place([
        { name: 'be', path: be },
        { name: 'fe', path: fe },
      ]),
      out,
    );
    expect(built.plugins.map((p) => p.name)).toEqual(['be']);
    expect(built.plugins[0]!.skills).toEqual([]);
    expect(built.skipped).toEqual([
      { repo: 'fe', reason: expect.stringContaining('không có .claude/skills | agents') },
    ]);

    const wrong = { ...place([{ name: 'be', path: be }]), baseBranch: 'khong-co' };
    const bad = await buildProjectPlugins(git, wrong, out);
    expect(bad.plugins).toEqual([]);
    expect(bad.skipped[0]!.reason).toContain('origin/khong-co');
  });
});
