import { basename, dirname } from 'node:path';
import { multiRepo, type ProjectRepo } from '../config';
import { errText, log } from '../log';
import type { Job } from '../store';
import {
  type Git,
  inPlaceChanges,
  mainBranchWarning,
  prepareInPlace,
  pushInPlace,
  removeHooks,
  WorkspaceRefused,
} from './git';
import type { PreparedWorkspace, Published, WorkspaceContext, WorkspaceStrategy } from './strategy';

const COMMITS_SHOWN = 5;

export const inPlaceWorkspace: WorkspaceStrategy = {
  mode: 'in_place',
  noBuiltinTools: false,
  prepare: (c, job) => (multiRepo(c.place) ? prepareMulti(c, job) : prepareSingle(c, job)),
};

async function prepareRepo(c: WorkspaceContext, job: Job, repo: string, name?: string) {
  const { git, place } = c;
  const fields = { job: job.id, agent: job.agent, ...(name ? { repo: name } : {}) };
  const onMain = await mainBranchWarning(git, place, repo);
  if (onMain) log('warn', 'repo đang ở main / master', { ...fields, task: job.label, message: onMain });
  const removed = await removeHooks(git, repo);
  if (removed.length) log('info', 'đã gỡ hook của runner (in_place không dùng)', { ...fields, hooks: removed });
  const start = await prepareInPlace(git, repo, place.baseBranch, place.workspace.allowBaseBranch);
  if (start.syncWarning)
    log('warn', 'không cập nhật được nhánh trước phiên', { ...fields, message: start.syncWarning });
  return start;
}

async function pushRepo(git: Git, start: { path: string; head: string; branch: string }, idle: string) {
  const ch = await inPlaceChanges(git, start.path, start.head, start.branch);
  const blocked = ch.touchesProtected || ch.branchChanged;
  let note = idle;
  let failure: string | undefined;
  if (ch.ahead > 0) {
    let pushed = 'CHƯA push';
    if (blocked) failure = 'Không push được';
    else {
      try {
        await pushInPlace(git, start.path, start.branch);
        pushed = 'đã push lên origin';
      } catch (e) {
        pushed = `⚠ CHƯA push — git push lỗi: ${errText(e).replace(/\s+/g, ' ').slice(0, 300)}`;
        failure = 'Không push được';
      }
    }
    const commits = ch.commits.slice(0, COMMITS_SHOWN).map((c) => `\`${c}\``);
    const more = ch.ahead > COMMITS_SHOWN ? ', …' : '';
    note = `${ch.ahead} commit mới trên nhánh \`${ch.branchNow || start.branch}\` (${pushed}): ${commits.join(', ')}${more}`;
  }
  if (ch.alreadyOnOrigin > 0)
    note += ` (không tính ${ch.alreadyOnOrigin} commit đã có trên origin được đưa vào nhánh giữa phiên)`;
  if (ch.touchesProtected)
    note += ' ⚠ Có thay đổi trong `agent-runner/` — runner KHÔNG push; người thật xem lại / bỏ commit đó rồi tự push.';
  if (ch.branchChanged)
    note += ` ⚠ Agent đã đổi nhánh (${start.branch} → ${ch.branchNow || 'detached HEAD'}) trái quy tắc — runner KHÔNG push, kiểm tra repo.`;
  if (ch.dirty) note += ' Còn thay đổi chưa commit trong workspace.';
  return { note, failure };
}

async function prepareSingle(c: WorkspaceContext, job: Job): Promise<PreparedWorkspace> {
  const start = await prepareRepo(c, job, c.place.repos[0]!.path);
  const publish = (): Promise<Published> => pushRepo(c.git, start, 'Phiên kết thúc, không có commit mới.');
  return { path: start.path, branch: start.branch, hasHistory: false, publish };
}

async function prepareMulti(c: WorkspaceContext, job: Job): Promise<PreparedWorkspace> {
  const { git, place } = c;
  const starts: { repo: ProjectRepo; start: Awaited<ReturnType<typeof prepareInPlace>> }[] = [];
  for (const repo of place.repos)
    try {
      starts.push({ repo, start: await prepareRepo(c, job, repo.path, repo.name) });
    } catch (e) {
      if (e instanceof WorkspaceRefused) throw new WorkspaceRefused(`repo ${repo.name}: ${e.message}`);
      throw e;
    }
  const branches = new Set(starts.map((s) => s.start.branch));
  if (branches.size > 1)
    throw new WorkspaceRefused(
      `các repo không cùng tên nhánh (${starts.map((s) => `${s.repo.name}: ${s.start.branch}`).join(', ')}) — checkout cùng một nhánh ở mọi repo trước khi giao việc`,
    );
  const branch = starts[0]!.start.branch;

  const publish = async (): Promise<Published> => {
    const lines: string[] = [];
    let failure: string | undefined;
    for (const { repo, start } of starts) {
      const r = await pushRepo(git, start, 'không đổi');
      lines.push(`${repo.name}: ${r.note}`);
      failure ??= r.failure;
    }
    return { note: lines.join(' · '), failure };
  };

  return {
    path: dirname(place.repos[0]!.path),
    branch,
    repos: place.repos.map((r) => basename(r.path)),
    hasHistory: false,
    publish,
  };
}
