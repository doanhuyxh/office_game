# Bộ điều phối agent (`agent-runner/`, TEST-44)

> Về [README](README.md) · cấu trúc mã + thêm cái mới vào đâu: [agent-runner-code.md](agent-runner-code.md) · model thật agent dùng: [agent-runner-model.md](agent-runner-model.md) · tin chat_mention / meeting_turn: [agent-runner-events.md](agent-runner-events.md) · tin đánh thức: [notifications-telegram.md](notifications-telegram.md) · đội agent: [agent-team.md](agent-team.md)

Dự án bun + TypeScript độc lập ở gốc repo, **không thư viện runtime** (Telegram / MCP qua `fetch`, YAML `Bun.YAML`, SQLite `bun:sqlite`). Không import mã `backend/` / `frontend/` — chỉ nói chuyện với OfficeHub qua `/mcp` (token AI của agent) và Telegram.

## Luồng

1. **Listener** (`runner.ts` → `telegram.ts`): mỗi agent long-poll `getUpdates` bằng **token bot của agent** (không mở cổng); offset lưu SQLite.
2. **Validator** (`validator.ts`):
   - `parseWake` (không gọi mạng): đúng `group_chat_id` + có dòng JSON (`employee_code`, `project_id`, `task_id`, `task_code`) với `employee_code` **trùng mã NV của agent**. KHÔNG kiểm người gửi / dòng nhắc bot (đã bỏ `notifier_bot`; key này trong `agents.yaml` nếu còn thì bị bỏ qua). Sai → bỏ qua, chỉ log. Tin `event: chat_mention` / `meeting_turn` đi luồng riêng (job chat / họp, chỉ tool MCP; đang họp thì việc chờ) — [agent-runner-events.md](agent-runner-events.md).
   - `checkTask` (MCP `get_task`, **lúc nhận tin và ngay trước khi chạy**): đúng dự án, vẫn giao cho chính agent (`assigneeEmployeeId` = id trong `get_my_profile`), chưa xong, mọi việc trong `dependsOn` đã `ready` (đã xong, hoặc đã tới cột dự án đánh dấu "việc sau được bắt đầu từ cột này" — vd Deploy; OfficeHub bản cũ không trả `ready` → theo `done`).
   - Không hỏi được OfficeHub (mạng / máy chủ đang deploy) → **thử lại nền** sau 30 giây / 2 phút / 10 phút (`ADMIT_RETRY_SEC`), hết lượt mới bỏ (việc còn được bắt bù lần khởi động sau). Lệnh `run` không thử lại; `stop()` huỷ lần thử lại đang chờ.
3. **Store** (`store.ts`, `{data_dir}/runner.db`): hàng đợi FIFO, **khoá theo khoá job** (cột `task_id`, trong mã là `job.key`; index unique khi queued / running), tổng ≤ `max_parallel`, mỗi agent 1 phiên. Tin mới tới khi khoá đang **chạy** (mọi loại job, kể cả việc: người thật trả việc / bình luận / @nhắc lúc bot đang làm) → `rerun = 1`; xong phiên handler gọi lại `accept` (hỏi lại OfficeHub) và chạy thêm một lượt — thường nối phiên, prompt chỉ đọc phần mới. Job về hàng đợi (`hold` / `requeue` / khởi động lại) → bỏ `rerun` (lúc chạy đã đọc trạng thái mới). Lược đồ nâng cấp theo `PRAGMA user_version` (danh sách `MIGRATIONS`, chỉ thêm bước ở cuối, không đổi tên / xoá cột để bản runner cũ vẫn mở được DB). Khởi động lại → job đang chạy dở về hàng đợi; runner được dừng (SIGTERM / deploy) giữa phiên → job đó cũng về hàng đợi (`store.requeue`), không ghi `failed`, không bình luận "phiên lỗi".
4. **Workspace** (`workspace/`: `git.ts` + một file mỗi mode): worktree `{worktrees_dir}/{mã NV}/{mã việc}` — ngoài repo, hoặc **trong repo nếu thư mục đã gitignore** (vd `/.officehub-runner/`, `doctor` bắt buộc; `EnvLoader` dừng ở gốc worktree nên không đọc `.env` production của repo chính), nhánh `agent/{nv}/{việc}` từ `origin/{base}` — `{base}` = `base_branch` của mục `projects` (không khai → `runner.base_branch`, mặc định main; vd dự án web base `developer`, dự án app base `main`; không khai ở cấp agent), PR merge vào đúng nhánh đó, `doctor` tắt agent nếu origin không có nhánh; việc được đánh thức lại dùng lại worktree. Cài hook `pre-push` (thư mục hooks chung của repo; **kiểm tra lại trước MỖI job**, bị xoá thì tạo lại, hook khác của người dùng thì không ghi đè và chỉ log cảnh báo): chặn push lên main / master + nhánh gốc của **mọi** cặp (agent, dự án) dùng chung repo đó (`repoBaseBranches`) và nhánh có thay đổi trong `agent-runner/` (mốc so của nhánh mới = nhánh gốc của dự án đang làm, env `OFFICEHUB_BASE_BRANCH`).
5. **Executor** (`executor/`): chạy CLI agent (adapter claude / codex / antigravity / cursor / custom), model thật, log tiến độ, sự kiện xem trực tiếp, văn phòng 3D, tiến trình, env — [agent-runner-executor.md](agent-runner-executor.md).
6. **Prompt** (`prompt/`): chỉ mã NV / mã việc / id + các bước `get_my_role` → `get_project` (workGuide) → `get_task` → làm → `comment_task` → chuyển trạng thái trước bước duyệt; agent **chỉ commit, không push / không tạo PR**; quy tắc cứng (không `.env`, không sửa `agent-runner/`, không duyệt, không production). Không chép nội dung việc.
7. **Publisher**: nhánh có commit mới → `git push` + `gh pr create` (PR đã có → dùng lại); chạm `agent-runner/` → không push. Runner `comment_task` một dòng: PR, thời gian, lượt, chi phí, token, ghi chú lỗi.

## Khởi động (TEST-158, TEST-159)

Log từng giai đoạn lúc khởi động và bắt bù việc đang giao — [agent-runner-startup.md](agent-runner-startup.md).

## Một agent nhiều dự án (TEST-200)

`agents[].projects` (bắt buộc với agent có repo; `repo` cấp agent đã bỏ → lỗi cấu hình): mỗi dự án OfficeHub một repo / nhánh gốc / mode; runner chọn theo `project_id` của tin (`workspaceFor`). Dự án chưa gắn repo → job `skipped` + bình luận; `doctor` đổi mã dự án → id và chỉ tắt riêng dự án lỗi — [agent-runner-projects.md](agent-runner-projects.md).

## Mode workspace

`workspace.mode` mỗi agent (mặc định cho các mục `projects`; từng mục khai riêng được, trừ `none`): `worktree` (mặc định, như trên) | `in_place` (commit thẳng vào nhánh đang checkout, runner push nhánh đó lên origin, không PR) | `none` (agent nghiệp vụ: không repo / git, chỉ tool MCP — TEST-80) | `review` (bot review: một thư mục review riêng cho mọi việc) — chi tiết, điều kiện từ chối, rủi ro `.env`: [agent-runner-workspace.md](agent-runner-workspace.md).

## Git (TEST-46) và Lệnh (`agent-runner/`)

Quy tắc git, bảng lệnh CLI (`doctor`, `start`, `run`, `report`, `usage push`, `cleanup`, `ui`, `mcp-bridge`, build / test / format) — [agent-runner-commands.md](agent-runner-commands.md). Giao diện web `start --ui` / `ui` — [agent-runner-ui.md](agent-runner-ui.md).

## Cấu hình

`agents.example.yaml` (file thật `chmod 600`, có token; `agent-runner/agents.yaml` + `/.officehub-runner/` trong `.gitignore`). Kiểm tra khi đọc: agent có repo phải khai `projects`, repo không nằm trong `worktrees_dir`, token `ohk_…`, username bot kết thúc `bot`, `bin` tuyệt đối… `runner.mcp_codemode: [chat, meeting]` = phiên chat / họp dùng MCP Code Mode (ít token hơn) — [mcp-codemode.md](mcp-codemode.md#agent-runner-test-273).

## Chưa làm (bước sau của TEST-44)

Chi tiết (đã làm sau TEST-44, việc còn lại): [agent-runner-backlog.md](agent-runner-backlog.md).
