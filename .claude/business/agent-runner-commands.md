# Agent-runner: lệnh CLI + git

> Phần của [agent-runner.md](agent-runner.md) — các lệnh của `agent-runner/` và quy tắc git (TEST-46).

## Git (TEST-46)

- `git.executable` (tuỳ chọn, đường dẫn tuyệt đối; trống = `git` trong PATH). Mọi lệnh git của runner qua lớp `Git` (`workspace/git.ts`); CLI agent / `gh` / hook dùng đúng git đó (thư mục của nó đặt đầu PATH). Khởi động / `doctor` chạy `git --version`: sai → mọi agent tắt, không nhận việc.
- **Tài khoản git của máy:** runner không ghi đè `user.name` / `user.email`, không lưu token git; push dùng credential helper / SSH key (`SSH_AUTH_SOCK`) sẵn có trong HOME. `GIT_TERMINAL_PROMPT=0` → thiếu đăng nhập thì lỗi ngay, không treo hỏi mật khẩu. `doctor` ghi commit sẽ đứng tên ai; thiếu `user.name` / `user.email` → agent tắt.
- **Đánh dấu commit của bot:** hook `commit-msg` (cài cạnh `pre-push`) chỉ khi có `OFFICEHUB_AGENT` (runner đặt cho CLI agent) → thêm trailer `Agent: <mã NV>`, `Task: <mã việc>`; tác giả giữ nguyên; commit của người không bị đụng.
- **Quy tắc:** mỗi việc một worktree + nhánh; hook `pre-push` chặn main / master, **force push** (remote không phải tổ tiên) và nhánh chạm `agent-runner/`; runner push không bao giờ `--force`; prompt cấm `git add -A` / `git add .`, sửa git config / hook.

## Lệnh (`agent-runner/`)

| Lệnh | Việc |
| --- | --- |
| `bun src/cli.ts doctor [--agent NV120] [--no-telegram] [--no-model-check]` | CLI `--version` + model thật (chạy thử), token đúng nhân viên, repo có origin, cài hook, bot Telegram (`getMe`), `gh auth status`; có `runner.mcp_codemode` → `tools/list ?codemode=1` thiếu `execute` thì cảnh báo + tạm tắt Code Mode loại phiên đó ([mcp-codemode.md](mcp-codemode.md#agent-runner-test-273)) |
| `bun src/cli.ts start [--no-model-check] [--no-catchup] [--ui [--port 7420]]` | Dịch vụ (systemd: `deploy/officehub-runner.service`); lúc khởi động bắt bù việc đang giao; `--ui` mở thêm giao diện web `127.0.0.1:7420` — [agent-runner-ui.md](agent-runner-ui.md) |
| `bun src/cli.ts ui [--port 7420]` | Giao diện web khi runner không chạy: sửa `agents.yaml`, doctor, job, chi phí, dọn dẹp — [agent-runner-ui.md](agent-runner-ui.md) |
| `bun src/cli.ts run --agent NV120 --task TEST-45` | Chạy ngay một việc (bỏ qua Telegram, vẫn hỏi lại OfficeHub) |
| `bun src/cli.ts report [--days 1]` | Chi phí theo agent, theo loại job (token không cache / ghi / đọc cache, tỉ lệ đọc cache) và theo model |
| `bun src/cli.ts usage push [--since yyyy-MM-dd] [--agent NV018] [--dry-run]` | Gửi bù chi phí / token các phiên chưa gửi lên OfficeHub ("Mức dùng AI") — [agent-runner-usage.md](agent-runner-usage.md) |
| `bun src/cli.ts cleanup [--agent NV018] [--dry-run]` | Dọn worktree / transcript / thư mục chạy của việc đã Xong + log job cũ (`start` tự chạy mỗi 6 giờ) — [agent-runner-cleanup.md](agent-runner-cleanup.md) |
| `bun src/cli.ts mcp-bridge --url <mcp> [--bearer-env OFFICEHUB_TOKEN]` | Không chạy tay: CLI agent (adapter `antigravity`) tự gọi làm máy chủ MCP stdio → HTTP, token lấy từ biến môi trường |
| (mọi lệnh) `--config <file>` | Đường dẫn cấu hình; mặc định `$RUNNER_CONFIG`, không có thì `/etc/officehub-runner/agents.yaml` |
| `bun run build` | Một file chạy `dist/officehub-runner` — build từ commit đã merge `main`, cài `/opt/officehub-runner/` |
| `bun run typecheck`, `bun test` | Bắt buộc khi đổi `agent-runner/` (CI job `agent-runner`) |
| `bun run format` | Định dạng `src/` + `tests/` bằng Biome (`biome.json`: rộng 120, nháy đơn); CI chạy `bun run format:check` |

Test: đơn vị (cấu hình, validator, adapter + mẫu stream-json, store, prompt, hook) + **tích hợp** `tests/flow.test.ts` (Telegram giả + MCP giả + CLI giả + repo bare: tin hợp lệ / giả mạo, worktree ngoài repo, push nhánh, bình luận chi phí, nối phiên, việc không còn giao, chạm `agent-runner/` → không push + hook chặn). Đã thử adapter `claude` với CLI thật (Haiku, có `--resume`).
