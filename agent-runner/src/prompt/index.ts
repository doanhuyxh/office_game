import type { WorkspaceMode } from '../config';
import type { WakeData } from '../validator';
import { finish, handoff, hardRules, intro, rules } from './common';
import * as inPlace from './in-place';
import * as none from './none';
import * as worktree from './worktree';

export interface PromptContext {
  mode: WorkspaceMode;
  branch: string;
  repos?: string[];
  resumed: boolean;
  continued?: boolean;
  shell?: boolean;
  related?: { dependsOn: string[]; blocks: string[] };
}

export function buildPrompt(w: WakeData, ctx: PromptContext): string {
  const start = intro(w, ctx.resumed, ctx.continued, ctx.related?.dependsOn);
  const end = handoff(ctx.related?.blocks);
  if (ctx.mode === 'none') {
    const shell = ctx.shell === true;
    return start + none.workStep(shell) + finish(w, shell) + end + hardRules(shell ? none.SHELL_RULES : none.RULES);
  }
  const m = ctx.mode === 'in_place' ? inPlace : worktree;
  const step = ctx.repos?.length ? m.multiRepoStep(ctx.branch, ctx.repos) : m.workStep(ctx.branch);
  return start + step + finish(w) + end + rules(m.GIT_RULES);
}

export type McpProfile = 'task' | 'chat' | 'meeting';

export function mcpConfig(url: string, profile?: McpProfile, codeMode = false) {
  let full = url;
  if (profile || codeMode) {
    const u = new URL(url);
    if (profile) u.searchParams.set('profile', profile);
    if (codeMode) u.searchParams.set('codemode', '1');
    full = u.toString();
  }
  return {
    mcpServers: { officehub: { type: 'http', url: full, headers: { Authorization: 'Bearer ${OFFICEHUB_TOKEN}' } } },
  };
}
