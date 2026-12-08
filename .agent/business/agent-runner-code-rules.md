# Quy tắc mã `agent-runner/` (clean code)

> Phần của [agent-runner-code.md](agent-runner-code.md) — các quy tắc viết mã của runner (format, HubEndpoint, registry, Sessions, migration…).

## Quy tắc

- **Format bằng Biome** (`bun run format`, CI chạy `format:check`): rộng 120, nháy đơn, mỗi câu lệnh một dòng.
- **Trả dữ liệu có cấu trúc, dựng chuỗi ở rìa**: kiểm tra trả `Finding`, chỉ `cli.ts` / log gọi `formatFinding`. Không so chuỗi `✘` / `⚠` để suy ra mức độ.
- **Request tới endpoint phụ của OfficeHub luôn qua `HubEndpoint`** (`post` / `get` không ném lỗi, trả `ok | invalid | denied | missing | error`); lỗi lặp ghi qua `FailureLog`. Không tự viết `fetch` + xử lý 401 / 404 trong bộ gửi mới.
- **Rẽ nhánh theo loại job / mode / CLI chỉ ở registry**: `Runner` không biết loại job cụ thể (`handlers[kind]`), handler việc không biết mode cụ thể (`workspaces[mode]`), ngoài `executor/adapters/` không có `kind === 'claude'` (`adapters[kind]`).
- **Repo / nhánh gốc / mode của một job lấy từ `workspaceFor(agent, job.project_id)`** (`config.ts`, TEST-200) — `AgentConfig` không có `repo` / `baseBranch`, không đọc thẳng `cfg.workspace` lúc chạy job; `null` = dự án chưa gắn repo trên máy này ([agent-runner-projects.md](agent-runner-projects.md)). Repo của dự án là danh sách `place.repos` (TEST-268) — duyệt cả danh sách, `multiRepo(place)` rẽ nhánh nhiều repo ([agent-runner-multi-repo.md](agent-runner-multi-repo.md)).
- **Phiên CLI luôn qua `Sessions`**: loại job mới chỉ lo kiểm tra + nơi chạy + prompt, không tự ghi `task_sessions` / `jobs` / mức dùng AI.
- **`runner.db` chỉ nâng cấp tiến, tương thích lùi**: mỗi bước `MIGRATIONS` chỉ thêm cột / điền dữ liệu. Cột `task_id` / `task_code` giữ tên cũ trong DB; mã đọc ra thành `job.key` (khoá job) / `job.label` (nhãn). `jobs.kind` luôn có giá trị (job cũ đã điền `task`).
- **Dữ liệu từ ngoài có kiểu ở biên, không `any`**: kết quả tool MCP theo `hub/types.ts`; `any` chỉ còn trong phần đọc stream-json của CLI (`executor/adapters/`) và YAML thô (`config.ts`).
- **Hằng số nhịp / ngưỡng đặt ở `policy.ts`**, không để số trần trong code.
- **Runner dừng giữa phiên** → `RunnerStopped` → `store.requeue` (job về hàng đợi, không ghi `failed`, không bình luận).
