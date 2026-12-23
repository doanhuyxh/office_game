# Agent-runner: nhiều repo — in_place, bot theo dõi, dọn dẹp

> Phần của [agent-runner-multi-repo.md](agent-runner-multi-repo.md) — mode in_place (TEST-270) và bot theo dõi / chờ commit / dọn dẹp (TEST-271) cho dự án nhiều repo.

## Mode in_place (TEST-270)

Chủ dự án chốt 2026-12-01: **chủ dự án tự giữ mọi repo sạch và cùng tên nhánh** — runner chỉ kiểm tra rồi từ chối, không tự đổi nhánh / dọn.

- **Nơi làm:** CLI chạy ở **thư mục cha chung** của các repo (prompt liệt kê thư mục con = tên thư mục của `path`). Các `path` không chung thư mục cha → lỗi cấu hình (không gom bằng symlink). Dự án một repo: CLI chạy ngay trong repo như cũ.
- `doctor`: thư mục cha không được là / nằm trong repo git; `.env*` ở thư mục cha và ở gốc **từng repo** → dự án tắt (trừ `allow_env_files: true`). Mỗi repo vẫn gỡ hook cũ của runner, cảnh báo nhánh / bẩn như một repo.
- **Trước phiên** (`prepareInPlace` từng repo, ghi `startHead` từng repo) — từ chối cả việc (job `skipped`, bình luận "KHÔNG chạy: repo <tên>: …") khi một repo còn thay đổi chưa commit (kể cả file mới), detached HEAD, đang ở main / master / nhánh base (trừ `allow_base_branch`), nhánh đã rẽ khác origin (máy chỉ cũ hơn → tự fast-forward, [agent-runner-workspace.md](agent-runner-workspace.md)); hoặc **các repo không cùng tên nhánh** ("các repo không cùng tên nhánh (be: x, fe: y)").
- **Sau phiên:** từng repo có commit mới (chưa có trên origin) → `git push origin <nhánh>` (không `--force`); không push khi repo đó bị đổi nhánh / chạm `agent-runner/` / push lỗi — repo khác vẫn push.
- **Bình luận:** `be: 2 commit mới trên nhánh \`feat-x\` (đã push lên origin): … · fe: 1 commit mới … (⚠ CHƯA push — git push lỗi: …) · app: không đổi`.
- Bot theo dõi vẫn không dùng được in_place (cần worktree / none) như một repo.

## Bot theo dõi, chờ commit, dọn dẹp (TEST-271)

- **Job theo dõi** (agent mode worktree): worktree TẠM chỉ đọc `FOLLOW-<việc>/{tên repo}/` cho MỌI repo (detached ở `origin/<base>`), CLI chạy ở thư mục cha; hook chặn push cài cho từng repo. Thư mục `FOLLOW-<việc>` đang là worktree cũ (từng khai một repo) → "KHÔNG chạy bước theo dõi: không tạo được worktree" kèm cách gỡ. Prompt (`followPrompt` `repos`): liệt kê thư mục con, tìm PR / commit ở mọi repo, lấy code trong đúng thư mục con, đọc `AGENTS.md` / `CLAUDE.md` từng repo, build / test theo repo có thay đổi.
- **Chờ commit có trên origin** (TEST-225, `commitsMissingInRepos`): fetch từng repo; hash có trên origin của **bất kỳ** repo nào là đủ — chỉ chờ khi còn hash chưa thấy ở repo nào. Nhịp 10 giây, trần 180 giây như cũ; fetch lỗi ở một repo → không chờ.
- **Dọn dẹp** (`core/cleanup.ts`, TEST-247): thư mục việc chứa worktree con (`childWorktrees`) → xét từng repo (`worktreeLeftovers`): một repo còn thay đổi chưa commit / commit chưa có trên origin → **giữ cả việc** (`GIỮ … repo fe: 1 commit chưa có trên origin`). Đạt → gỡ từng worktree con + nhánh local của việc ở từng repo, rồi xoá thư mục cha. `cleanup --dry-run` in `(repo: app, be, fe)` sau thư mục.
- Dự án một repo: theo dõi / chờ commit / dọn dẹp giữ nguyên như trước.
