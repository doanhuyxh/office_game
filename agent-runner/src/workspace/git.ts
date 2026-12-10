import { chmodSync, existsSync, mkdirSync, readdirSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs';
import { delimiter, dirname, isAbsolute, join } from 'node:path';
import { isInside, type ProjectWorkspace } from '../config';

export interface Sh {
  code: number;
  out: string;
  err: string;
}

/** Chạy lệnh (không qua shell) và chờ xong. */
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

/**
 * Mọi lệnh git của runner đi qua đây với file chạy từ cấu hình `git.executable` (TEST-46; trống = "git" trong PATH).
 * Không ghi đè user.name / user.email, không giữ token: dùng cấu hình git + credential helper / SSH key sẵn có trong HOME.
 * `GIT_TERMINAL_PROMPT=0`: thiếu thông tin đăng nhập → lỗi ngay, không treo chờ nhập mật khẩu.
 */
export class Git {
  constructor(
    readonly bin: string,
    readonly env: Record<string, string> = process.env as Record<string, string>,
  ) {}

  /** Bản dùng env khác (HOME / PATH của agent). */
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

  /** PATH có thư mục của git cấu hình ở đầu → CLI agent, gh, hook đều gọi đúng git này. */
  pathWithGit(path: string | undefined) {
    return isAbsolute(this.bin) ? [dirname(this.bin), path].filter(Boolean).join(delimiter) : (path ?? '');
  }

  /** Kiểm tra lúc khởi động: file chạy được + phiên bản. Lỗi → ném (runner không nhận việc). */
  async version() {
    if (isAbsolute(this.bin) && !existsSync(this.bin)) throw new Error(`git.executable ${this.bin} không tồn tại`);
    const r = await this.run('/', '--version').catch((e) => ({ code: 1, out: '', err: String(e) }));
    if (r.code !== 0) throw new Error(`git.executable ${this.bin} không chạy được: ${r.err || r.out}`);
    return r.out;
  }

  /** Danh tính commit lấy từ cấu hình git của máy (repo / global của HOME). Thiếu → null. */
  async identity(repo: string) {
    const name = (await this.run(repo, 'config', 'user.name')).out;
    const email = (await this.run(repo, 'config', 'user.email')).out;
    return name && email ? { name, email } : null;
  }
}

/** Nhánh của việc: agent/<mã NV>/<mã việc> (chữ thường). */
export const branchName = (employeeCode: string, taskCode: string) =>
  `agent/${employeeCode.toLowerCase()}/${taskCode.toLowerCase()}`;

/** Thư mục chặn: agent không được đổi mã runner (agent sửa được luật / bộ điều phối của chính nó). */
export const PROTECTED_PATHS = ['agent-runner/'];

export const PRE_PUSH_MARK = '# officehub-agent-runner pre-push';
export const COMMIT_MSG_MARK = '# officehub-agent-runner commit-msg';

/** Biến môi trường runner đặt cho CLI agent — hook commit-msg dựa vào đây để gắn trailer (commit của người không bị đụng). */
export const AGENT_ENV = 'OFFICEHUB_AGENT',
  TASK_ENV = 'OFFICEHUB_TASK',
  /** Phiên chỉ đọc (review, TEST-167) — hook pre-push chặn mọi push. */
  READONLY_ENV = 'OFFICEHUB_READONLY',
  /** Nhánh gốc của agent đang chạy (`base_branch`) — hook pre-push dùng làm mốc so cho nhánh mới (xem {@link prePushHook}). */
  BASE_ENV = 'OFFICEHUB_BASE_BRANCH';

/**
 * Hook pre-push (nằm ở .git/hooks — dùng chung cho mọi worktree của repo): chặn push lên main / master, chặn force push (commit trên remote
 * không phải tổ tiên của commit đẩy lên) và chặn nhánh có thay đổi trong agent-runner/. Áp dụng cho cả agent tự `git push` lẫn runner.
 * Lớp bảo vệ thật vẫn là branch protection + CODEOWNERS trên GitHub.
 */
export function prePushHook(baseBranches: string[]) {
  // Repo dùng chung cho nhiều agent khác nhánh gốc: chặn push lên nhánh gốc của MỌI agent; phạm vi so `agent-runner/` của nhánh mới lấy theo
  // nhánh gốc của agent đang push (biến BASE_ENV, runner đặt trong env của agent), không có biến → nhánh gốc đầu tiên.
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

/**
 * Hook commit-msg: chỉ khi commit được tạo trong phiên agent ($${AGENT_ENV} có giá trị) → thêm trailer "Agent: <mã NV>" + "Task: <mã việc>".
 * Không đổi tác giả (vẫn là tài khoản git của máy). Commit của người (không có biến) → không làm gì.
 */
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

/** Cài / cập nhật hook pre-push + commit-msg. Hook khác đã có (không phải của runner) → không ghi đè, trả cảnh báo. */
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

/**
 * Mode in_place không dùng hook (runner push thẳng nhánh đang checkout — kể cả main khi allow_base_branch — nên hook pre-push của runner sẽ chặn nhầm) → gỡ hook DO RUNNER cài (có dấu PRE_PUSH_MARK / COMMIT_MSG_MARK).
 * Hook khác của người dùng (không có dấu) giữ nguyên. Trả tên các hook đã gỡ.
 */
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

/** Thư mục của việc: {worktreesDir}/{mã NV}/{mã việc} — dự án một repo: chính là worktree; nhiều repo: thư mục cha chứa các worktree con. */
export const taskDir = (worktreesDir: string, employeeCode: string, taskCode: string) =>
  join(worktreesDir, employeeCode, taskCode.toUpperCase());

/**
 * Worktree riêng cho việc: {worktreesDir}/{mã NV}/{mã việc} (dự án nhiều repo — TEST-269: `.../{mã việc}/{sub}`, sub = tên repo).
 * Đã có (việc bị trả về) → dùng lại, nhánh giữ nguyên.
 * Chưa có worktree:
 * - nhánh `agent/<nv>/<việc>` có ở local → gắn worktree vào nhánh đó;
 * - không có ở local nhưng CÓ trên origin (máy mới / data bị xoá, TEST-142) → fetch rồi tạo nhánh local từ origin/<nhánh> — làm tiếp phần đã push,
 *   không tạo lại từ base (trước đây mất phần việc cũ, lần push sau còn bị hook chặn vì không fast-forward);
 * - không có ở đâu → nhánh mới từ origin/{base}.
 * `existing` = nhánh đã có từ trước (local / origin) → việc là làm tiếp.
 */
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

/**
 * Worktree cho phiên theo dõi của agent có repo (dự án nhiều repo — TEST-271: `FOLLOW-{mã việc}/{tên repo}`, CLI chạy ở thư mục cha) (TEST-180, trước là phiên review TEST-167): `{worktrees_dir}/{mã NV}/FOLLOW-{mã việc}` ở
 * `origin/{base}` (detached); đã có thì dùng lại và đưa về `origin/{base}` (checkout --force). Agent tự lấy nhánh / PR của người làm
 * (`gh pr checkout --detach`, hoặc `git fetch` + checkout FETCH_HEAD) vì người làm có thể chạy in_place (nhánh không đoán được). Cùng đường dẫn
 * → nối được phiên CLI cũ. Không publish; push bị hook chặn ({@link READONLY_ENV}).
 */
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

/**
 * File / thư mục không bị `git clean` xoá trong thư mục review: cache build dùng lại giữa các việc (dependency FE, output .NET) và `.env*`
 * người dùng tự đặt (không phải file của repo). Mẫu kiểu .gitignore không có `/` → khớp ở mọi cấp thư mục.
 */
export const REVIEW_KEEP = ['node_modules', 'bin', 'obj', '.env', '.env.*'];

/**
 * Mode review: đưa thư mục review (bản clone RIÊNG, dùng lại cho mọi việc) về đúng commit cần xem trước phiên theo dõi:
 * fetch mọi nhánh của origin → `reset --hard` + `clean -ffdx` (bỏ mọi thay đổi / file phiên trước để lại, trừ {@link REVIEW_KEEP}) →
 * checkout detached commit MỚI NHẤT trong `hashes` (hash ghi trong bình luận của việc) có trong repo; không hash nào dùng được → `origin/{base}`.
 * Trả thư mục + ref đã checkout + hash ngắn của HEAD. Lệnh git lỗi → ném.
 */
export async function prepareReviewDir(git: Git, repo: string, baseBranch: string, hashes: string[]) {
  await git.out(repo, 'fetch', '--quiet', '--prune', 'origin');
  await git.out(repo, 'reset', '--quiet', '--hard');
  await git.out(repo, 'clean', '-ffdxq', ...REVIEW_KEEP.flatMap((k) => ['-e', k]));
  const commit = await newestCommit(git, repo, hashes);
  const ref = commit ?? `origin/${baseBranch}`;
  await git.out(repo, 'checkout', '--quiet', '--force', '--detach', ref);
  return { path: repo, ref, head: await git.out(repo, 'rev-parse', '--short', 'HEAD'), fromComment: !!commit };
}

/** Trong các hash (có thể là hash ngắn / chuỗi hex không phải commit), hash là commit có trong repo và mới nhất (theo ngày commit); không có → undefined. */
export async function newestCommit(git: Git, repo: string, hashes: string[]): Promise<string | undefined> {
  const found: string[] = [];
  for (const h of hashes) {
    const r = await git.run(repo, 'rev-parse', '--verify', '--quiet', `${h}^{commit}`);
    if (r.code === 0 && r.out && !found.includes(r.out)) found.push(r.out);
  }
  if (found.length <= 1) return found[0];
  return (await git.out(repo, 'rev-list', '--no-walk', '--date-order', ...found)).split('\n')[0] || found[0];
}

/**
 * Fetch mọi nhánh của origin rồi trả các hash CHƯA nằm trong nhánh nào của origin (TEST-225) — hash lạ / mơ hồ / không phải commit cũng
 * tính là chưa có. `hashes` phải là hex thuần (`commitRefs`). Fetch lỗi → ném.
 */
export async function commitsMissingOnOrigin(git: Git, repo: string, hashes: string[]): Promise<string[]> {
  await git.out(repo, 'fetch', '--quiet', 'origin');
  const missing: string[] = [];
  for (const hash of hashes) {
    const r = await git.run(repo, 'for-each-ref', '--count=1', `--contains=${hash}`, 'refs/remotes/origin');
    if (r.code !== 0 || !r.out) missing.push(hash);
  }
  return missing;
}

/**
 * Dự án nhiều repo (TEST-271): hash được coi là có khi tìm thấy trên origin của BẤT KỲ repo nào → trả các hash chưa thấy ở repo nào.
 * Fetch lỗi ở một repo → ném (như {@link commitsMissingOnOrigin}).
 */
export async function commitsMissingInRepos(git: Git, repos: string[], hashes: string[]): Promise<string[]> {
  let missing = hashes;
  for (const repo of repos) {
    if (!missing.length) break;
    missing = await commitsMissingOnOrigin(git, repo, missing);
  }
  return missing;
}

/** Số commit của nhánh chưa có trên origin/{base} + file đổi (để chặn agent-runner/). */
export async function branchChanges(git: Git, worktree: string, baseBranch: string) {
  const ahead = Number(await git.out(worktree, 'rev-list', '--count', `origin/${baseBranch}..HEAD`));
  const files =
    ahead > 0
      ? (await git.out(worktree, 'diff', '--name-only', `origin/${baseBranch}...HEAD`)).split('\n').filter(Boolean)
      : [];
  const dirty = (await git.out(worktree, 'status', '--porcelain')).length > 0;
  return { ahead, files, dirty, touchesProtected: files.some((f) => PROTECTED_PATHS.some((p) => f.startsWith(p))) };
}

/**
 * Push nhánh (không bao giờ --force) + mở PR bằng gh (đăng nhập sẵn trong HOME hoặc GH_TOKEN trong env_file). PR đã có → trả link cũ.
 */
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

/** Sửa thân PR (dự án nhiều repo — TEST-269: dẫn link các PR khác của cùng việc). Lỗi → ném. */
export async function editPrBody(git: Git, cwd: string, url: string, body: string) {
  const r = await sh(['gh', 'pr', 'edit', url, '--body', body], cwd, { ...git.env, GIT_TERMINAL_PROMPT: '0' });
  if (r.code !== 0) throw new Error(`gh pr edit lỗi: ${r.err || r.out}`);
}

/**
 * Mode in_place: push nhánh đang checkout lên origin (không bao giờ --force, không mở PR, không đổi upstream của nhánh).
 * Remote đã có commit khác (non-fast-forward) / thiếu quyền → ném lỗi; commit vẫn nằm trên máy.
 */
export async function pushInPlace(git: Git, repo: string, branch: string) {
  const push = await git.run(repo, 'push', '--quiet', 'origin', `refs/heads/${branch}:refs/heads/${branch}`);
  if (push.code !== 0) throw new Error(push.err || push.out);
}

/** Workspace không đủ điều kiện để agent làm việc (in_place) — không phải lỗi hệ thống: job bị bỏ + báo lại trong việc. */
export class WorkspaceRefused extends Error {}

/**
 * Mode in_place: agent làm ngay trong `repo`, trên nhánh đang checkout — không fetch, không tạo nhánh / worktree.
 * Từ chối khi: đang detached HEAD; đang ở nhánh base / main / master (trừ allowBaseBranch); còn thay đổi chưa commit (kể cả file mới chưa theo dõi)
 * — tránh lẫn / ghi đè việc đang làm dở của người. Trả HEAD trước khi chạy để đếm commit mới sau phiên.
 */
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
  return { path: repo, branch, head: await git.out(repo, 'rev-parse', 'HEAD') };
}

/** Sau phiên in_place: commit mới so với HEAD lúc bắt đầu, file đổi, còn dirty không, có bị đổi nhánh không. */
export async function inPlaceChanges(git: Git, repo: string, startHead: string, startBranch: string) {
  const commits = (await git.out(repo, 'log', '--format=%h %s', `${startHead}..HEAD`)).split('\n').filter(Boolean);
  const files = commits.length
    ? (await git.out(repo, 'diff', '--name-only', startHead, 'HEAD')).split('\n').filter(Boolean)
    : [];
  const dirty = (await git.out(repo, 'status', '--porcelain')).length > 0;
  const branchNow = (await git.run(repo, 'symbolic-ref', '--short', '-q', 'HEAD')).out;
  return {
    commits,
    ahead: commits.length,
    files,
    dirty,
    branchChanged: branchNow !== startBranch,
    branchNow,
    touchesProtected: files.some((f) => PROTECTED_PATHS.some((p) => f.startsWith(p))),
  };
}

/**
 * Repo `repo` (một repo của dự án `place`) đang đứng trên main / master → câu cảnh báo (KHÔNG chặn; in ở `doctor` / khởi động và log đầu mỗi job). Nhánh khác / detached HEAD → ''.
 * in_place chưa bật allow_base_branch đã bị từ chối + cảnh báo riêng nên bỏ qua ở đây.
 */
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

/**
 * Worktree của việc còn thứ chưa nằm trên origin không (dọn việc đã xong, TEST-247): thay đổi chưa commit (kể cả file mới không bị ignore),
 * commit chưa có ở nhánh nào của origin. Trả lý do không xoá được; undefined = xoá an toàn. Lệnh git lỗi → ném.
 */
export async function worktreeLeftovers(git: Git, path: string): Promise<string | undefined> {
  if ((await git.out(path, 'status', '--porcelain')).trim()) return 'còn thay đổi chưa commit';
  const ahead = Number(await git.out(path, 'rev-list', '--count', 'HEAD', '--not', '--remotes=origin'));
  if (ahead > 0) return `${ahead} commit chưa có trên origin`;
  return undefined;
}

/**
 * Thư mục việc của dự án nhiều repo (TEST-269 / 271): không phải worktree, chứa các worktree con `{tên repo}/` → trả tên các thư mục con đó;
 * thư mục là worktree (dự án một repo) / không có worktree con → [].
 */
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

/** Gỡ worktree khỏi repo của nó (`git worktree remove`, metadata cũng mất) và xoá nhánh local `branch` nếu có — nhánh lấy lại được từ origin. */
export async function removeWorktree(git: Git, path: string, branch?: string): Promise<void> {
  const common = await git.out(path, 'rev-parse', '--path-format=absolute', '--git-common-dir');
  const repo = dirname(common);
  await git.out(repo, 'worktree', 'remove', '--force', path);
  if (branch) await git.run(repo, 'branch', '-D', branch);
}
