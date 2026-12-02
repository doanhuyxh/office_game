import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { multiRepo, type ProjectRepo, repoBaseBranches } from '../config';
import type { Job } from '../store';
import { errText, log } from '../log';
import {
  branchChanges,
  type Git,
  editPrBody,
  installHooks,
  mainBranchWarning,
  prepareWorktree,
  publish as pushAndOpenPr,
  taskDir,
  WorkspaceRefused,
} from './git';
import type { PreparedWorkspace, Published, WorkspaceContext, WorkspaceStrategy } from './strategy';

/**
 * Mode worktree (mặc định): mỗi việc một worktree + nhánh `agent/<nv>/<việc>`; sau phiên runner push nhánh và mở PR vào nhánh base.
 * Nhánh chạm `agent-runner/` → không push (hook pre-push cũng chặn).
 * Dự án nhiều repo (TEST-269): `{NV}/{việc}/` là thư mục cha (không phải repo), mỗi repo một worktree con `{tên repo}/` cùng nhánh; sau phiên
 * repo nào có commit thì push + PR repo đó, PR dẫn link qua lại.
 */
export const worktreeWorkspace: WorkspaceStrategy = {
  mode: 'worktree',
  noBuiltinTools: false,
  prepare: (c, job) => (multiRepo(c.place) ? prepareMulti(c, job) : prepareSingle(c, job)),
};

const prBody = (job: Job) =>
  `Việc OfficeHub **${job.label}** — agent ${job.agent}, tạo tự động bởi agent-runner (TEST-44). Người thật review trước khi merge.`;

/** Kiểm tra / cài hook + cảnh báo main trước job, rồi dựng worktree của một repo (`sub` = thư mục con khi dự án nhiều repo). */
async function prepareRepo(c: WorkspaceContext, job: Job, repo: string, sub?: string) {
  const { git, place, config } = c;
  const fields = { job: job.id, agent: job.agent, ...(sub ? { repo: sub } : {}) };
  const onMain = await mainBranchWarning(git, place, repo);
  if (onMain) log('warn', 'repo đang ở main / master', { ...fields, task: job.label, message: onMain });
  // Hook có thể bị xoá sau lúc khởi động → trước mỗi job kiểm tra, thiếu thì tạo lại (hook khác của người dùng: không ghi đè, chỉ cảnh báo).
  for (const message of await installHooks(git, repo, repoBaseBranches(config, repo)))
    log('warn', 'hook git', { ...fields, message });
  const ws = await prepareWorktree(git, repo, config.worktreesDir, job.agent, job.label, place.baseBranch, sub);
  if (ws.existing === 'origin')
    log('info', 'máy chưa có nhánh việc — lấy lại từ origin để làm tiếp', { ...fields, branch: ws.branch });
  return ws;
}

/** Kết quả đẩy một worktree: số commit mới, link PR, lỗi (đã ghi rõ), có chạm `agent-runner/`, còn thay đổi chưa commit. */
interface RepoPush {
  ahead: number;
  prUrl?: string;
  error?: string;
  failure?: string;
  touchesProtected: boolean;
  dirty: boolean;
}

async function pushRepo(git: Git, path: string, branch: string, base: string, title: string, body: string) {
  const ch = await branchChanges(git, path, base);
  const r: RepoPush = { ahead: ch.ahead, touchesProtected: ch.touchesProtected, dirty: ch.dirty };
  if (ch.touchesProtected) r.failure = 'Không push được';
  else if (ch.ahead > 0)
    try {
      r.prUrl = await pushAndOpenPr(git, path, branch, base, title, body);
    } catch (e) {
      r.error = errText(e);
      r.failure = r.error.startsWith('git push lỗi') ? 'Không push được' : 'Không tạo được PR';
    }
  return r;
}

async function prepareSingle(c: WorkspaceContext, job: Job): Promise<PreparedWorkspace> {
  const { git, place } = c;
  const ws = await prepareRepo(c, job, place.repos[0]!.path);
  const publish = async (title: string): Promise<Published> => {
    const r = await pushRepo(git, ws.path, ws.branch, place.baseBranch, title, prBody(job));
    const dirty = r.dirty ? 'Còn thay đổi chưa commit trong worktree.' : '';
    const withDirty = (note: string) => [note, dirty].filter(Boolean).join(' ');
    if (r.touchesProtected)
      return {
        note: withDirty(
          '⚠ Nhánh có thay đổi trong `agent-runner/` — runner KHÔNG push. Người thật kiểm tra worktree trên máy agent.',
        ),
        failure: r.failure,
      };
    if (r.ahead === 0) return { note: withDirty('Phiên kết thúc, nhánh không có commit mới.') };
    if (r.error) return { note: withDirty(`⚠ Không push / tạo được PR: ${r.error}`), failure: r.failure };
    return { prUrl: r.prUrl, note: dirty };
  };
  return { path: ws.path, branch: ws.branch, hasHistory: ws.reused || !!ws.existing, publish };
}

async function prepareMulti(c: WorkspaceContext, job: Job): Promise<PreparedWorkspace> {
  const { git, place, config } = c;
  const dir = taskDir(config.worktreesDir, job.agent, job.label);
  if (existsSync(join(dir, '.git')))
    throw new WorkspaceRefused(
      `thư mục việc ${dir} là worktree cũ (dự án từng khai một repo) — gỡ worktree đó (git worktree remove) rồi giao lại`,
    );
  const prepared: { repo: ProjectRepo; ws: Awaited<ReturnType<typeof prepareRepo>> }[] = [];
  for (const repo of place.repos) prepared.push({ repo, ws: await prepareRepo(c, job, repo.path, repo.name) });
  const branch = prepared[0]!.ws.branch;
  const order = place.repos.map((r) => r.name).join(' → ');

  const publish = async (title: string): Promise<Published> => {
    const body = `${prBody(job)}\n\nViệc này dùng nhiều repo của dự án — thứ tự merge: ${order} (backend trước, rồi FE / APP).`;
    const results: (RepoPush & { name: string; path: string })[] = [];
    for (const { repo, ws } of prepared)
      results.push({
        name: repo.name,
        path: ws.path,
        ...(await pushRepo(git, ws.path, branch, place.baseBranch, title, body)),
      });
    const prs = results.filter((r) => r.prUrl);
    if (prs.length > 1) {
      // PR cùng việc dẫn link qua lại — tạo xong cả rồi mới biết link nên sửa lại thân PR; lỗi chỉ ghi log (PR vẫn có).
      const links = prs.map((r) => `- ${r.name}: ${r.prUrl}`).join('\n');
      for (const r of prs)
        await editPrBody(git, r.path, r.prUrl!, `${body}\n\nPR cùng việc:\n${links}`).catch((e) =>
          log('warn', 'không sửa được thân PR để dẫn link các PR khác', {
            job: job.id,
            repo: r.name,
            error: errText(e),
          }),
        );
    }
    const line = (r: (typeof results)[number]) => {
      const dirty = r.dirty ? ' (còn thay đổi chưa commit)' : '';
      if (r.touchesProtected) return `${r.name}: ⚠ có thay đổi trong \`agent-runner/\` — KHÔNG push${dirty}`;
      if (r.ahead === 0) return `${r.name}: không đổi${dirty}`;
      if (r.error)
        return `${r.name}: ⚠ Không push / tạo được PR (${r.ahead} commit): ${r.error.replace(/\s+/g, ' ').slice(0, 300)}${dirty}`;
      return `${r.name}: PR ${r.prUrl} (${r.ahead} commit)${dirty}`;
    };
    return {
      note: results.map(line).join(' · '),
      prUrls: prs.map((r) => r.prUrl!),
      failure: results.find((r) => r.failure)?.failure,
    };
  };

  return {
    path: dir,
    branch,
    repos: place.repos.map((r) => r.name),
    hasHistory: prepared.some(({ ws }) => ws.reused || !!ws.existing),
    publish,
  };
}
