# Cấu trúc mã `agent-runner/` (clean code)

> Về [agent-runner.md](agent-runner.md). File này nói **mã nằm ở đâu và thêm cái mới vào đâu**; nghiệp vụ ở các file `agent-runner-*.md` khác.

## Cây `src/`

| Nơi | Việc |
| --- | --- |
| `cli.ts` | Đọc dòng lệnh (`node:util` `parseArgs` — cờ lạ báo lỗi, mã thoát 2), đọc cấu hình, mở `Store` + `Runner`, gọi lệnh trong bảng `COMMANDS` |
| `commands/` | Mỗi lệnh một file trả mã thoát: `start.ts`, `doctor.ts`, `run.ts`, `report.ts`, `usage-push.ts`, `cleanup.ts`, `ui.ts`; `context.ts` (`CliContext`, `CliFlags`). Lệnh `mcp-bridge` (CLI agent tự gọi, không đọc `agents.yaml`) xử lý thẳng trong `cli.ts` → `hub/mcp-bridge.ts` |
| `runner.ts` | Nối dây: tạo agent, Listener (Telegram), `accept(agent, wake)` (nhận tin, chung cho mọi loại), Scheduler, `process(job)` gọi handler của loại job |
| `jobs/` | Mỗi loại job một handler (`JobHandler` ở `handler.ts`): `task.ts`, `chat.ts`, `meeting.ts`, `follow.ts` (người theo dõi, TEST-180); registry `index.ts` theo `Wake['kind']` (job loại cũ trong DB → `currentKind`). Handler khai: khoá + nhãn job, câu log, `admit` (hỏi lại OfficeHub lúc nhận tin), `run` (kiểm tra lại → phiên CLI → kết quả) |
| `policy.ts` | Mọi hằng số chính sách: `RESUME_MAX_GAP_MIN`, `MEETING_*`, `SCHEDULE_POLL_MS`, `TELEGRAM_RETRY_SEC`, `USAGE_LIMIT_*` |
| `core/agent.ts` | `AgentState` (cấu hình + client + bộ gửi + kết quả kiểm tra của một agent) |
| `core/env.ts` | `agentEnv` (env của tiến trình con, không kế thừa env runner), `agentHome` |
| `core/cleanup.ts` | `Cleaner`: dọn việc đã xong khỏi máy ([agent-runner-cleanup.md](agent-runner-cleanup.md)) |
| `core/live.ts` | `LiveFeed` (`live`): sự kiện phiên CLI + log runner trong bộ nhớ cho giao diện web ([agent-runner-ui.md](agent-runner-ui.md)) |
| `ui/` | Giao diện web cục bộ: `server.ts` (`UiServer`), `config-file.ts` (sửa `agents.yaml`), `views.ts`, `page.html` |
| `core/paths.ts` | `workDir`, `jobDir`, `projectFilesAbove` |
| `core/session.ts` | `Sessions`: vòng đời một phiên CLI dùng chung cho mọi loại job — `resumeFor` → `run` → `record` (phiên + transcript) → `finish` (kết quả + mức dùng AI); `succeeded(out)`; `RunnerStopped` |
| `doctor/` | `agent.ts`: mỗi bước kiểm tra một hàm, lỗi ném `CheckFailed`; `model.ts`: chạy thử model; `finding.ts`: `Finding { level, agent, scope, text }` + `formatFinding` / `hasFailure` |
| `hub/` | Mọi thứ nói chuyện với OfficeHub: `client.ts` (tool MCP), `types.ts` (kiểu kết quả tool: `TaskDetail`, `ChatSummary`, `MeetingState` — mọi trường tuỳ chọn, `validator.ts` kiểm tra), `endpoint.ts` (`HubEndpoint` + `FailureLog`), `presence.ts`, `activity.ts`, `usage.ts`, `transcript.ts`, `mcp-bridge.ts` (cầu nối MCP stdio → HTTP) |
| `executor/` | `Adapter` (`types.ts`) + `run.ts` (chạy tiến trình), `adapters/index.ts` (registry `adapters` / `ExecutorKind`), mỗi CLI một thư mục `adapters/<tên>/` (`claude/`: `index.ts` + `events.ts` + `home.ts`; `codex/`, `antigravity/`, `cursor/`: `index.ts` + `events.ts` + `session.ts`; `custom/`), `adapters/shared.ts` (đọc JSONL, đọc MCP của job, cảnh báo HOME), `events.ts`, `model.ts` |
| `prompt/` | Prompt theo mode (`worktree.ts` / `in-place.ts` / `none.ts`) + `chat.ts` / `meeting.ts` / `follow.ts`; `common.ts` (phần chung mọi mode), `system.ts` (system prompt ngắn cho phiên chỉ MCP), `index.ts` (ghép theo mode) |
| `workspace/` | `git.ts`: lớp `Git`, hook, lệnh git của worktree / in_place / PR. Mỗi mode một `WorkspaceStrategy` (`strategy.ts`): `worktree.ts`, `in-place.ts`, `none.ts` — `prepare(c, job)` trả nơi làm + hàm `publish` (`c.place` = nơi làm của dự án, không đọc `agent.repo`); registry `index.ts` |
| `store.ts`, `validator.ts`, `config.ts`, `telegram.ts`, `log.ts`, `report.ts` | Hàng đợi SQLite · kiểm tra tin đánh thức · đọc `agents.yaml` · Bot API · log · bảng `report` |

## Test (`tests/`)

Mỗi module một file cùng tên: `config`, `validator`, `executor`, `log`, `prompt`, `store`, `presence`, `endpoint`, `activity`, `usage`, `transcript`, `events`, `catchup`, `cleanup`, `codemode`, `mcp-bridge`, `multi-repo` (`*.test.ts`); cấu hình mẫu dùng chung ở `tests/fixtures/config.ts`. Tích hợp cả luồng (Telegram giả + MCP giả + CLI giả + repo bare): `flow.test.ts`, `meeting.test.ts`. Thêm module → thêm file test cùng tên, không dồn vào file chung.

## Quy tắc

Chi tiết: [agent-runner-code-rules.md](agent-runner-code-rules.md).

## Thêm cái mới vào đâu

| Cần thêm | Sửa |
| --- | --- |
| Bước kiểm tra `doctor` | Một hàm trong `doctor/agent.ts`, gọi trong `diagnoseAgent` |
| Kênh báo cáo mới lên OfficeHub | File mới trong `hub/` dùng `HubEndpoint` + `FailureLog`; gắn vào `AgentState` |
| Hằng số chính sách | `policy.ts` |
| Lệnh CLI | `commands/<tên>.ts` (kiểu `Command`) + một dòng trong `COMMANDS` và `HELP` (`cli.ts`) + bảng lệnh ở [agent-runner.md](agent-runner.md) |
| Tool MCP runner gọi thêm | Hàm trong `hub/client.ts` + kiểu kết quả trong `hub/types.ts` (trường tuỳ chọn) + kiểm tra ở nơi dùng |
| Cột / bảng mới trong `runner.db` | Một bước mới ở CUỐI `MIGRATIONS` (`store.ts`) + cột trong `JOB_SELECT` / `SESSION_SELECT` + trường trong `Job` / `SessionRow` |
| Adapter CLI (opencode, cursor, gemini…) | Thư mục `executor/adapters/<tên>/` + một dòng trong `adapters/index.ts` — các bước: [agent-runner-adapters.md](agent-runner-adapters.md) |
| Loại job / sự kiện Telegram mới | Hình dạng tin trong `EVENT_SHAPES` (`validator.ts`) + `JobKind` (`store.ts`) + `jobs/<tên>.ts` hiện thực `JobHandler` + một dòng trong `jobs/index.ts` (+ hồ sơ tool `McpProfile` nếu cần) |
| Mode workspace mới | `workspace/<tên>.ts` hiện thực `WorkspaceStrategy` + registry `workspace/index.ts` + `WorkspaceMode` (`config.ts`) + prompt của mode (`prompt/`) + bước kiểm tra trong `doctor/agent.ts` |

## Chỗ còn rẽ nhánh theo loại (biết trước khi mở rộng)

Còn ngoài registry: thứ tự ưu tiên job họp nằm trong SQL `claimNext` (`store.ts`); mode workspace còn rẽ nhánh ở `doctor/agent.ts` và `prompt/index.ts`; `ExecutorConfig` (`config.ts`) còn gộp trường riêng của `claude` (`maxTurns`, `light`) và của `custom` (`args`, `resumeArgs`, `outputFormat`).
