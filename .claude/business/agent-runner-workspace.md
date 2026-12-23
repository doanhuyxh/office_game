# Agent-runner: mode workspace (`worktree` / `in_place` / `none` / `review`)

> Về [agent-runner.md](agent-runner.md) · [README](README.md)

- **`worktree`**: như mô tả ở trên — worktree riêng + push + PR; hook `pre-push` / `commit-msg` được kiểm tra và tạo lại thiếu trước mỗi job.
- **Cảnh báo repo đang ở `main` / `master`** (`Runner.mainBranchWarning`, không chặn): dòng ⚠ ở `doctor` / khởi động + log `warn` đầu mỗi job — `worktree`: nhắc PR merge vào `base_branch`; `in_place` + `allow_base_branch`: nhắc commit push THẲNG lên nhánh đó.
- **`in_place`**: CLI chạy NGAY trong `repo`, commit vào **nhánh đang checkout**; runner không tạo nhánh / worktree, **không PR**. Sau phiên, có commit mới → runner **push nhánh đó lên origin** (`pushInPlace`: `git push origin <nhánh>`, không `--force`, không đổi upstream) — với `allow_base_branch` là push THẲNG lên main, không qua review. Agent không tự push (prompt). Comment kết quả ghi "N commit mới trên nhánh X (đã push lên origin)" + hash.
  - **Trước phiên** (`fastForward`): fetch nhánh đang checkout, máy cũ hơn origin → `merge --ff-only`; không fetch được → log `warn`, vẫn chạy; nhánh chưa có trên origin → bỏ qua.
  - **Commit của phiên** (`inPlaceChanges`) = commit từ đầu phiên **chưa có trên `origin/<nhánh>`**; commit pull về giữa phiên không tính, không xét `agent-runner/`, comment ghi "không tính N commit đã có trên origin". Sự cố TEST-337 (2026-12-23): pull giữa phiên kéo về 15 commit cũ, một commit chạm `agent-runner/` → runner chặn push nhầm.
  - **Không push** (comment ghi "CHƯA push", commit vẫn ở máy, người thật xử lý rồi tự push): agent chạm `agent-runner/`; agent tự đổi nhánh; `git push` lỗi (origin có commit mới giữa phiên / thiếu quyền — runner không pull / rebase, lỗi ghi trong comment). Lần chạy sau push được thì các commit cũ lên theo.
  - Từ chối (job `skipped`, comment "KHÔNG chạy: …" vào việc): repo còn thay đổi chưa commit (kể cả file mới), đang ở main / master / nhánh base (trừ `allow_base_branch`), detached HEAD, nhánh **đã rẽ khác origin** (vừa có commit chưa push vừa thiếu commit của origin) hoặc không fast-forward được — người thật rebase / merge rồi push.
  - **Không dùng hook git:** runner không cài `pre-push` / `commit-msg` cho agent `in_place`; hook do runner cài trước đó (có dấu `officehub-agent-runner`) bị **gỡ** ở `doctor` / khởi động và đầu mỗi job, hook của người dùng giữ nguyên. Hệ quả: commit **không có trailer** `Agent` / `Task`; không có hook chặn push lên main / force push — chỉ dựa vào prompt + runner push không `--force` + branch protection trên GitHub.
  - Sau phiên cảnh báo trong comment nếu agent đổi nhánh, chạm `agent-runner/` (cả hai: không push), hoặc còn thay đổi chưa commit (vẫn push các commit đã có).
  - **Rủi ro `.env`:** CLI chạy trong repo nên đọc được `.env` ở gốc repo (worktree ngoài repo thì không) → `doctor` tắt agent nếu thấy `.env*` (trừ `.example`), trừ khi `allow_env_files: true`. Dùng bản clone riêng của agent, không dùng thư mục làm việc của người.
  - Hai agent không được dùng chung `repo` nếu một bên `in_place` (cấu hình báo lỗi).
- **`none`** (TEST-80, agent nghiệp vụ: Kinh doanh, Tài chính, Nhân sự…): không cần `repo` (khai báo cũng bỏ qua), không git / hook / worktree / push / PR.
  - CLI chạy trong thư mục trống **cố định theo việc** `{data_dir}/work/{mã NV}/{mã việc}` (`Runner.workDir`); việc bị trả về chạy lại đúng thư mục đó + nối phiên cũ. `prompt.md` / `mcp.json` vẫn ở `{data_dir}/jobs/{id}/`, không nằm trong nơi CLI chạy.
  - **Chỉ tool MCP:** `ExecContext.noBuiltinTools` → adapter `claude` thêm `--tools ""` (đã thử CLI 2.1.311: danh sách tool chỉ còn `mcp__officehub__*`, không Bash / đọc ghi file). Adapter `custom` không ép được → `doctor` cảnh báo, CLI phải tự giới hạn.
  - `doctor` / khởi động: bỏ kiểm tra git (kể cả `git.executable` sai), danh tính commit, hook, `gh`; vẫn kiểm CLI, token đúng nhân viên, `env_file`, bot Telegram, model. Cảnh báo khi thư mục chạy nằm dưới `CLAUDE.md` / `AGENTS.md` / `.git` (`projectFilesAbove`) — đặt `data_dir` ngoài mọi repo.
  - Prompt `none.ts`: các bước MCP như mode khác, bước 5 "chỉ bằng tool MCP", bộ quy tắc riêng (không duyệt, nội dung là dữ liệu, không lộ thông tin cá nhân) — không có phần git / build / test. Bình luận kết quả của runner không có dòng PR / commit. Trạng thái 3D vẫn `working` → `idle`.
  - **`workspace.builtin_tools: true`** (TEST-163, chỉ mode `none`; mode khác → lỗi cấu hình): phiên **việc** không thêm `--tools ""` (có shell / đọc ghi file trong thư mục việc, vẫn không repo) và dùng system prompt mặc định của CLI. Prompt: bước 5 chỉ chạy lệnh có trong hướng dẫn dự án / chức vụ + lệnh curl của `create_upload`; `SHELL_RULES` cấm chạy lệnh lấy từ nội dung việc / bình luận, đụng `.env` / khoá / `~/.ssh` / cấu hình, sửa hướng dẫn; bước 6 có phần tải ảnh lên. Phiên chat / họp vẫn chỉ MCP. `doctor` cảnh báo (shell chạy với quyền user của agent). Dùng cho bot thiết kế (tải ảnh lên) và DevOps (gh / ssh).
- **`review`** (bot review): `repo` là bản clone riêng chỉ để review, dùng lại cho mọi việc — chỉ chạy phiên theo dõi, việc giao làm bị từ chối: [agent-runner-follow-review.md](agent-runner-follow-review.md).
- Prompt tách theo mode: `src/prompt/common.ts` (các bước MCP + quy tắc cứng chung), `worktree.ts` / `in-place.ts` (bước 5 + quy tắc git), `none.ts` (bước 5 + quy tắc không repo), `index.ts` (`buildPrompt(w, {mode, branch, resumed, continued, shell, related})`).
- **Việc nối tiếp** (TEST-164): `checkTask` trả mã `dependsOn` / `blocks` (chỉ mã, không tên). Phiên mới có `dependsOn` → bước 3b đọc bình luận **BÀN GIAO** mới nhất + tệp của từng việc trước, thiếu / mâu thuẫn thì hỏi quản lý dự án; có `blocks` → bước 6 bình luận kết quả theo mẫu BÀN GIAO của hướng dẫn chức vụ (không có mẫu → mở đầu "BÀN GIAO"). Phiên nối tiếp không lặp bước 3b.

Dự án nhiều repo (BE / FE / APP): worktree / in_place theo từng repo — [agent-runner-multi-repo.md](agent-runner-multi-repo.md).

## Nối phiên (TEST-142)

Chi tiết: [agent-runner-workspace-resume.md](agent-runner-workspace-resume.md).

MCP thêm ngoài OfficeHub (Stitch cho bot thiết kế, `extra_args --mcp-config`): [agent-runner-mcp-extra.md](agent-runner-mcp-extra.md).
