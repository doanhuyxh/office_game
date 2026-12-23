import { chmodSync, existsSync, mkdirSync, readdirSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs';
import { delimiter, dirname, isAbsolute, join } from 'node:path';
import { isInside, type ProjectWorkspace } from '../config';

export interface Sh {
  code: number;
  out: string;
  err: string;
}

export async function sh(cmd: string[], cwd: string, env?: Record<string, string>, timeoutMs?: number): Promise<Sh> {
  const p = Bun.spawn(cmd, {
    cwd,
    env: env ?? (process.env as Record<string, string>),
    stdout: 'pipe',
    stderr: 'pipe',
    ...(timeoutMs ? { timeout: timeoutMs } : {}),
  });
  const [out, err] = await Promise.all([new Response(p.stdout).text(), new Response(p.stderr).text()]);
  return { code: await p.exited, out: out.trim(), err: err.trim() };
}

/* `GIT_TERMINAL_PROMPT=0`: git thiếu thông tin đăng nhập → lỗi ngay, không treo chờ nhập mật khẩu. */
export class Git {
  constructor(
    readonly bin: string,
    readonly env: Record<string, string> = process.env as Record<string, string>,
  ) {}

  withEnv(env: Record<string, string>) {
    return new Git(this.bin, env);
  }

  run(cwd: string, ...args: string[]) {
    return sh([this.bin, ...args], cwd, { ...this.env, GIT_TERMINAL_PROMPT: '0' });
  }

  async out(cwd: string, ...args: string[]) {
    const r = await this.run(cwd, ...args);
    if (r.code !== 0) throw new Error(`git ${args[0]} lỗi: ${r.err || r.out}`);
    return r.out;
  }

  pathWithGit(path: string | undefined) {
    return isAbsolute(this.bin) ? [dirname(this.bin), path].filter(Boolean).join(delimiter) : (path ?? '');
  }

  async version() {
    if (isAbsolute(this.bin) && !existsSync(this.bin)) throw new Error(`git.executable ${this.bin} không tồn tại`);
    const r = await this.run('/', '--version').catch((e) => ({ code: 1, out: '', err: String(e) }));
    if (r.code !== 0) throw new Error(`git.executable ${this.bin} không chạy được: ${r.err || r.out}`);
    return r.out;
  }

  async identity(repo: string) {
    const name = (await this.run(repo, 'config', 'user.name')).out;
    const email = (await this.run(repo, 'config', 'user.email')).out;
    return name && email ? { name, email } : null;
  }
}

export const branchName = (employeeCode: string, taskCode: string) =>
  `agent/${employeeCode.toLowerCase()}/${taskCode.toLowerCase()}`;

export const PROTECTED_PATHS = ['agent-runner/'];

export const PRE_PUSH_MARK = '# officehub-agent-runner pre-push';
export const COMMIT_MSG_MARK = '# officehub-agent-runner commit-msg';

export const AGENT_ENV = 'OFFICEHUB_AGENT',
  TASK_ENV = 'OFFICEHUB_TASK',
  READONLY_ENV = 'OFFICEHUB_READONLY',
  BASE_ENV = 'OFFICEHUB_BASE_BRANCH';

/* Hook của git nằm ở `.git/hooks` — dùng chung cho mọi worktree của repo. */
export function prePushHook(baseBranches: string[]) {
  const protectedRefs = [...new Set([...baseBranches, 'main', 'master'])].map((b) => `refs/heads/${b}`).join('|');
  const fallbackBase = baseBranches[0] ?? 'main';
  return `#!/bin/sh
${PRE_PUSH_MARK} — do runner cài, đừng sửa tay (TEST-44, TEST-46)
if [ -n "$${READONLY_ENV}" ]; then
  echo "agent-runner: phiên review chỉ đọc — không push" >&2; exit 1
fi
zero=0000000000000000000000000000000000000000
base="$${BASE_ENV}"
[ -z "$base" ] && base="${fallbackBase}"
while read local_ref local_sha remote_ref remote_sha; do
  case "$remote_ref" in
    ${protectedRefs})
      echo "agent-runner: không push lên $remote_ref" >&2; exit 1 ;;
  esac
  [ "$local_sha" = "$zero" ] && continue
  if [ "$remote_sha" != "$zero" ] && ! git merge-base --is-ancestor "$remote_sha" "$local_sha" 2>/dev/null; then
    echo "agent-runner: không force push $remote_ref" >&2; exit 1
  fi
  if [ "$remote_sha" = "$zero" ]; then range="origin/$base..$local_sha"; else range="$remote_sha..$local_sha"; fi
  if git diff --name-only $range 2>/dev/null | grep -q '^${PROTECTED_PATHS[0]}'; then
    echo "agent-runner: nhánh có thay đổi trong ${PROTECTED_PATHS[0]} — agent không được sửa bộ điều phối" >&2; exit 1
  fi
done
exit 0
`;
}

export function commitMsgHook() {
  return `#!/bin/sh
${COMMIT_MSG_MARK} — do runner cài, đừng sửa tay (TEST-46)
[ -z "$${AGENT_ENV}" ] && exit 0
git interpret-trailers --in-place --if-exists addIfDifferent --trailer "Agent: $${AGENT_ENV}" "$1" || exit 1
if [ -n "$${TASK_ENV}" ]; then
  git interpret-trailers --in-place --if-exists addIfDifferent --trailer "Task: $${TASK_ENV}" "$1" || exit 1
fi
exit 0
`;
}

export async function installHooks(git: Git, repo: string, baseBranches: string[]): Promise<string[]> {
  const common = await git.out(repo, 'rev-parse', '--git-common-dir');
  const dir = join(isAbsolute(common) ? common : join(repo, common), 'hooks');
  mkdirSync(dir, { recursive: true });
  const warnings: string[] = [];
  for (const [name, mark, body] of [
    ['pre-push', PRE_PUSH_MARK, prePushHook(baseBranches)],
    ['commit-msg', COMMIT_MSG_MARK, commitMsgHook()],
  ] as const) {
    const path = join(dir, name);
    if (existsSync(path) && !readFileSync(path, 'utf8').includes(mark)) {
      warnings.push(`${path} đã có hook khác — không ghi đè, tự gộp phần của runner`);
      continue;
    }
    writeFileSync(path, body);
    chmodSync(path, 0o755);
  }
  return warnings;
}

export async function removeHooks(git: Git, repo: string): Promise<string[]> {
  const common = await git.out(repo, 'rev-parse', '--git-common-dir');
  const dir = join(isAbsolute(common) ? common : join(repo, common), 'hooks');
  const removed: string[] = [];
  for (const [name, mark] of [
    ['pre-push', PRE_PUSH_MARK],
    ['commit-msg', COMMIT_MSG_MARK],
  ] as const) {
    const path = join(dir, name);
    if (existsSync(path) && readFileSync(path, 'utf8').includes(mark)) {
      unlinkSync(path);
      removed.push(name);
    }
  }
  return removed;
}

export const taskDir = (worktreesDir: string, employeeCode: string, taskCode: string) =>
  join(worktreesDir, employeeCode, taskCode.toUpperCase());

export async function prepareWorktree(
  git: Git,
  repo: string,
  worktreesDir: string,
  employeeCode: string,
  taskCode: string,
  baseBranch: string,
  sub?: string,
): Promise<{ path: string; branch: string; reused: boolean; existing?: 'local' | 'origin' }> {
  const dir = taskDir(worktreesDir, employeeCode, taskCode);
  const path = sub ? join(dir, sub) : dir;
  if (isInside(repo, path)) throw new Error('repo không được nằm trong worktree');
  const branch = branchName(employeeCode, taskCode);
  await git.out(repo, 'fetch', '--quiet', 'origin', baseBranch);
  if (existsSync(join(path, '.git'))) return { path, branch, reused: true, existing: 'local' };
  mkdirSync(dirname(path), { recursive: true });
  if ((await git.run(repo, 'rev-parse', '--verify', '--quiet', `refs/heads/${branch}`)).code === 0) {
    await git.out(repo, 'worktree', 'add', path, branch);
    return { path, branch, reused: false, existing: 'local' };
  }
  if ((await git.run(repo, 'ls-remote', '--exit-code', '--heads', 'origin', branch)).code === 0) {
    await git.out(repo, 'fetch', '--quiet', 'origin', `+refs/heads/${branch}:refs/remotes/origin/${branch}`);
    await git.out(repo, 'worktree', 'add', '-b', branch, path, `origin/${branch}`);
    return { path, branch, reused: false, existing: 'origin' };
  }
  await git.out(repo, 'worktree', 'add', '-b', branch, path, `origin/${baseBranch}`);
  return { path, branch, reused: false };
}

export async function prepareFollowWorktree(
  git: Git,
  repo: string,
  worktreesDir: string,
  employeeCode: string,
  taskCode: string,
  baseBranch: string,
  sub?: string,
): Promise<string> {
  const dir = join(worktreesDir, employeeCode, `FOLLOW-${taskCode.toUpperCase()}`);
  if (sub && existsSync(join(dir, '.git')))
    throw new Error(
      `${dir} là worktree theo dõi cũ (dự án từng khai một repo) — gỡ nó (git worktree remove) rồi chạy lại`,
    );
  const path = sub ? join(dir, sub) : dir;
  if (isInside(repo, path)) throw new Error('repo không được nằm trong worktree');
  await git.out(repo, 'fetch', '--quiet', 'origin', baseBranch);
  if (existsSync(join(path, '.git'))) {
    await git.out(path, 'checkout', '--quiet', '--force', '--detach', `origin/${baseBranch}`);
    return path;
  }
  mkdirSync(dirname(path), { recursive: true });
  await git.out(repo, 'worktree', 'add', '--detach', path, `origin/${baseBranch}`);
  return path;
}

/* Mẫu loại trừ của `git clean` kiểu .gitignore: không có `/` → khớp ở mọi cấp thư mục. */
export const REVIEW_KEEP = ['node_modules', 'bin', 'obj', '.env', '.env.*'];

export async function prepareReviewDir(git: Git, repo: string, baseBranch: string, hashes: string[]) {
  await git.out(repo, 'fetch', '--quiet', '--prune', 'origin');
  await git.out(repo, 'reset', '--quiet', '--hard');
  await git.out(repo, 'clean', '-ffdxq', ...REVIEW_KEEP.flatMap((k) => ['-e', k]));
  const commit = await newestCommit(git, repo, hashes);
  const ref = commit ?? `origin/${baseBranch}`;
  await git.out(repo, 'checkout', '--quiet', '--force', '--detach', ref);
  return { path: repo, ref, head: await git.out(repo, 'rev-parse', '--short', 'HEAD'), fromComment: !!commit };
}

export async function newestCommit(git: Git, repo: string, hashes: string[]): Promise<string | undefined> {
  const found: string[] = [];
  for (const h of hashes) {
    const r = await git.run(repo, 'rev-parse', '--verify', '--quiet', `${h}^{commit}`);
    if (r.code === 0 && r.out && !found.includes(r.out)) found.push(r.out);
  }
  if (found.length <= 1) return found[0];
  return (await git.out(repo, 'rev-list', '--no-walk', '--date-order', ...found)).split('\n')[0] || found[0];
}

export async function commitsMissingOnOrigin(git: Git, repo: string, hashes: string[]): Promise<string[]> {
  await git.out(repo, 'fetch', '--quiet', 'origin');
  const missing: string[] = [];
  for (const hash of hashes) {
    const r = await git.run(repo, 'for-each-ref', '--count=1', `--contains=${hash}`, 'refs/remotes/origin');
    if (r.code !== 0 || !r.out) missing.push(hash);
  }
  return missing;
}

export async function commitsMissingInRepos(git: Git, repos: string[], hashes: string[]): Promise<string[]> {
  let missing = hashes;
  for (const repo of repos) {
    if (!missing.length) break;
    missing = await commitsMissingOnOrigin(git, repo, missing);
  }
  return missing;
}

export async function branchChanges(git: Git, worktree: string, baseBranch: string) {
  const ahead = Number(await git.out(worktree, 'rev-list', '--count', `origin/${baseBranch}..HEAD`));
  const files =
    ahead > 0
      ? (await git.out(worktree, 'diff', '--name-only', `origin/${baseBranch}...HEAD`)).split('\n').filter(Boolean)
      : [];
  const dirty = (await git.out(worktree, 'status', '--porcelain')).length > 0;
  return { ahead, files, dirty, touchesProtected: files.some((f) => PROTECTED_PATHS.some((p) => f.startsWith(p))) };
}

export async function publish(
  git: Git,
  worktree: string,
  branch: string,
  baseBranch: string,
  title: string,
  body: string,
) {
  const push = await git.run(worktree, 'push', '--quiet', '-u', 'origin', branch);
  if (push.code !== 0) throw new Error(`git push lỗi: ${push.err || push.out}`);
  const env = { ...git.env, GIT_TERMINAL_PROMPT: '0' };
  const existing = await sh(
    ['gh', 'pr', 'list', '--head', branch, '--state', 'open', '--json', 'url', '--jq', '.[0].url'],
    worktree,
    env,
  );
  if (existing.code === 0 && existing.out) return existing.out;
  const pr = await sh(
    ['gh', 'pr', 'create', '--base', baseBranch, '--head', branch, '--title', title, '--body', body],
    worktree,
    env,
  );
  if (pr.code !== 0) throw new Error(`gh pr create lỗi: ${pr.err || pr.out}`);
  return pr.out.split('\n').pop()!;
}

export async function editPrBody(git: Git, cwd: string, url: string, body: string) {
  const r = await sh(['gh', 'pr', 'edit', url, '--body', body], cwd, { ...git.env, GIT_TERMINAL_PROMPT: '0' });
  if (r.code !== 0) throw new Error(`gh pr edit lỗi: ${r.err || r.out}`);
}

export async function pushInPlace(git: Git, repo: string, branch: string) {
  const push = await git.run(repo, 'push', '--quiet', 'origin', `refs/heads/${branch}:refs/heads/${branch}`);
  if (push.code !== 0) throw new Error(push.err || push.out);
}

export class WorkspaceRefused extends Error {}

export async function prepareInPlace(git: Git, repo: string, baseBranch: string, allowBaseBranch: boolean) {
  const branch = (await git.run(repo, 'symbolic-ref', '--short', '-q', 'HEAD')).out;
  if (!branch) throw new WorkspaceRefused('repo đang ở detached HEAD — checkout một nhánh trước khi giao việc');
  if (!allowBaseBranch && [baseBranch, 'main', 'master'].includes(branch))
    throw new WorkspaceRefused(
      `repo đang ở nhánh ${branch} — chuyển sang nhánh làm việc (hoặc bật workspace.allow_base_branch)`,
    );
  const dirty = (await git.out(repo, 'status', '--porcelain')).split('\n').filter(Boolean);
  if (dirty.length)
    throw new WorkspaceRefused(
      `repo còn ${dirty.length} thay đổi chưa commit (vd ${dirty[0]!.trim()}) — commit / stash trước khi giao việc`,
    );
  const syncWarning = await fastForward(git, repo, branch);
  return { path: repo, branch, head: await git.out(repo, 'rev-parse', 'HEAD'), syncWarning };
}

const trackingRef = (branch: string) => `refs/remotes/origin/${branch}`;

async function fastForward(git: Git, repo: string, branch: string): Promise<string | undefined> {
  const remote = await git.run(repo, 'ls-remote', '--exit-code', '--heads', 'origin', `refs/heads/${branch}`);
  if (remote.code === 2) return undefined;
  const ref = trackingRef(branch);
  const fetched =
    remote.code === 0 ? await git.run(repo, 'fetch', '--quiet', 'origin', `+refs/heads/${branch}:${ref}`) : remote;
  if (fetched.code !== 0) return `không fetch được origin/${branch}: ${(fetched.err || fetched.out).slice(0, 200)}`;
  const count = async (range: string) => Number(await git.out(repo, 'rev-list', '--count', range));
  const behind = await count(`HEAD..${ref}`);
  if (!behind) return undefined;
  const ahead = await count(`${ref}..HEAD`);
  if (ahead)
    throw new WorkspaceRefused(
      `nhánh ${branch} đã rẽ khác origin (${ahead} commit chưa push, thiếu ${behind} commit của origin) — tự rebase / merge rồi push trước khi giao việc`,
    );
  const merged = await git.run(repo, 'merge', '--quiet', '--ff-only', ref);
  if (merged.code !== 0)
    throw new WorkspaceRefused(
      `không fast-forward được nhánh ${branch} lên origin: ${(merged.err || merged.out).replace(/\s+/g, ' ').slice(0, 200)}`,
    );
  return undefined;
}

export async function inPlaceChanges(git: Git, repo: string, startHead: string, startBranch: string) {
  const lines = async (...args: string[]) => (await git.out(repo, ...args)).split('\n').filter(Boolean);
  const ref = trackingRef(startBranch);
  const tracked = (await git.run(repo, 'rev-parse', '--verify', '--quiet', ref)).code === 0;
  const own = [`${startHead}..HEAD`, ...(tracked ? ['--not', ref] : [])];
  const commits = await lines('log', '--format=%h %s', ...own);
  const total = Number(await git.out(repo, 'rev-list', '--count', `${startHead}..HEAD`));
  const changed = new Set(commits.length ? await lines('diff', '--name-only', startHead, 'HEAD') : []);
  const touched = commits.length ? await lines('log', '-c', '--name-only', '--format=', ...own) : [];
  const files = [...new Set(touched)].filter((f) => changed.has(f));
  const dirty = (await git.out(repo, 'status', '--porcelain')).length > 0;
  const branchNow = (await git.run(repo, 'symbolic-ref', '--short', '-q', 'HEAD')).out;
  return {
    commits,
    ahead: commits.length,
    alreadyOnOrigin: total - commits.length,
    files,
    dirty,
    branchChanged: branchNow !== startBranch,
    branchNow,
    touchesProtected: files.some((f) => PROTECTED_PATHS.some((p) => f.startsWith(p))),
  };
}

export async function mainBranchWarning(git: Git, place: ProjectWorkspace, repo: string): Promise<string> {
  const { workspace, baseBranch } = place;
  if (workspace.mode === 'none' || workspace.mode === 'review') return '';
  const cur = (await git.run(repo, 'symbolic-ref', '--short', '-q', 'HEAD')).out;
  if (cur !== 'main' && cur !== 'master') return '';
  if (workspace.mode === 'in_place')
    return workspace.allowBaseBranch
      ? `repo đang ở nhánh ${cur} — commit của agent sẽ được push THẲNG lên ${cur}, không qua PR`
      : '';
  return `repo đang ở nhánh ${cur} — nhánh việc tách từ origin/${baseBranch} và PR merge vào ${baseBranch}`;
}

export async function worktreeLeftovers(git: Git, path: string): Promise<string | undefined> {
  if ((await git.out(path, 'status', '--porcelain')).trim()) return 'còn thay đổi chưa commit';
  const ahead = Number(await git.out(path, 'rev-list', '--count', 'HEAD', '--not', '--remotes=origin'));
  if (ahead > 0) return `${ahead} commit chưa có trên origin`;
  return undefined;
}

export function childWorktrees(dir: string): string[] {
  if (existsSync(join(dir, '.git'))) return [];
  try {
    return readdirSync(dir)
      .filter((name) => existsSync(join(dir, name, '.git')))
      .sort();
  } catch {
    return [];
  }
}

export async function removeWorktree(git: Git, path: string, branch?: string): Promise<void> {
  const common = await git.out(path, 'rev-parse', '--path-format=absolute', '--git-common-dir');
  const repo = dirname(common);
  await git.out(repo, 'worktree', 'remove', '--force', path);
  if (branch) await git.run(repo, 'branch', '-D', branch);
}
