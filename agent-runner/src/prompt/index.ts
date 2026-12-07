import type { WorkspaceMode } from '../config';
import type { WakeData } from '../validator';
import { finish, handoff, hardRules, intro, rules } from './common';
import * as inPlace from './in-place';
import * as none from './none';
import * as worktree from './worktree';

export interface PromptContext {
  mode: WorkspaceMode;
  branch: string;
  /** Dự án nhiều repo (TEST-269 / 270): tên các repo = thư mục con của thư mục chạy. Một repo → không đặt. */
  repos?: string[];
  /** Nối phiên CLI cũ (agent còn nhớ). */
  resumed: boolean;
  /** Phiên mới nhưng việc đã từng làm (worktree / nhánh / phiên cũ còn dấu) → đọc Bàn giao trước (TEST-142). */
  continued?: boolean;
  /** Mode none + `workspace.builtin_tools` (TEST-163): có shell, không repo. */
  shell?: boolean;
  /** Mã việc phải xong trước / đang chờ việc này (TEST-164) — chỉ mã, không tên. */
  related?: { dependsOn: string[]; blocks: string[] };
}

/**
 * Prompt chung cho mọi CLI: CHỈ có mã nhân viên / mã việc / id + các bước đọc qua MCP và cách kết thúc.
 * KHÔNG chép tên / mô tả / bình luận việc (agent tự đọc qua MCP, coi là dữ liệu) — tránh đưa nội dung người khác viết vào chỉ dẫn.
 * Bước 5 (cách làm việc với git) và quy tắc git khác nhau theo mode → mỗi mode một file; phần còn lại ở common.ts.
 * Mode none (agent nghiệp vụ, không repo): bước 5 chỉ dùng tool MCP, bộ quy tắc riêng không có phần git / file.
 */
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

/** Hồ sơ tool của OfficeHub.Mcp theo loại phiên (TEST-143): `tools/list` chỉ trả tool hợp loại phiên → bớt token schema mỗi lượt gọi model. */
export type McpProfile = 'task' | 'chat' | 'meeting';

/**
 * Cấu hình MCP cho CLI (định dạng mcpServers): token KHÔNG nằm trong file mà lấy từ biến môi trường OFFICEHUB_TOKEN của tiến trình.
 * `profile` → `?profile=…` trên URL (máy chủ bản cũ bỏ qua tham số lạ → đủ tool như trước). `codeMode` → thêm `codemode=1` (TEST-273):
 * máy chủ trả search_tools + execute + tool ghi của hồ sơ thay cho schema mọi tool đọc; máy chủ chưa có Code Mode bỏ qua tham số.
 */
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
