/** Mode worktree: nhánh riêng cho việc, runner sẽ push + mở PR sau phiên. */

export function workStep(branch: string): string {
  return `5. Làm việc trong thư mục hiện tại: worktree riêng, nhánh ${branch}. Đọc AGENTS.md của repo và làm đúng luật trong đó (build / test phải pass).
   Commit thay đổi vào nhánh này: chỉ "git add <file>" đúng file bạn đã sửa (KHÔNG "git add -A" / "git add ."), không đổi git user.name / user.email
   (commit đứng tên tài khoản git của máy, hook tự thêm trailer Agent / Task). KHÔNG push, KHÔNG tạo PR — bộ điều phối sẽ push và mở PR.
`;
}

/** Dự án nhiều repo (TEST-269): thư mục hiện tại là thư mục cha (không phải repo), mỗi repo một worktree con cùng nhánh. */
export function multiRepoStep(branch: string, repos: string[]): string {
  return `5. Thư mục hiện tại KHÔNG phải repo: dự án gồm ${repos.length} repo, mỗi repo là một worktree riêng trong thư mục con cùng tên —
   ${repoList(repos)}. Cả ${repos.length} worktree cùng nhánh ${branch}. Tự xem việc cần sửa repo nào; repo không cần đổi thì để nguyên.
   Trước khi sửa một repo: đọc AGENTS.md / CLAUDE.md của RIÊNG repo đó (thư mục cha không có hướng dẫn) và làm đúng luật trong đó.
   Mỗi repo commit riêng ngay trong thư mục của repo đó: chỉ "git add <file>" đúng file bạn đã sửa (KHÔNG "git add -A" / "git add ."), không đổi
   git user.name / user.email (hook tự thêm trailer Agent / Task). Chạy build / test theo hướng dẫn của TỪNG repo đã sửa.
   Làm tiếp việc cũ: xem git log / git diff của từng repo so với nhánh gốc.
   KHÔNG push, KHÔNG tạo PR — bộ điều phối push và mở PR cho từng repo có commit.
`;
}

/** `be/, fe/, app/` — thư mục con của từng repo. */
export const repoList = (repos: string[]) => repos.map((r) => `${r}/`).join(', ');

export const GIT_RULES = '- Không push lên main, không force push, không đổi remote, không sửa git config / hook.';
