# Nghiệp vụ — bộ điều phối agent `agent-runner/`

> Một phần mục lục [README.md](README.md); MCP / bot / họp agent ở [index-ai.md](index-ai.md). Chỉ mở file cần cho task.

| Khi sửa | Đọc |
| --- | --- |
| Tổng quan: Telegram → kiểm tra lại qua MCP → CLI trong worktree riêng → PR + bình luận chi phí; mode `none` cho agent nghiệp vụ (không repo / git, chỉ tool MCP; `builtin_tools: true` = có shell); việc nối tiếp đọc BÀN GIAO của việc `dependsOn` | [agent-runner.md](agent-runner.md) |
| Executor: adapter CLI (claude / codex / antigravity / cursor / custom), model thật, log tiến độ, văn phòng 3D, env | [agent-runner-executor.md](agent-runner-executor.md) |
| Skill + subagent riêng của dự án cho phiên `claude` (plugin theo job từ `origin/<base>`, `project_skills` / `project_commands` — TEST-288) | [agent-runner-project-skills.md](agent-runner-project-skills.md) |
| Lúc khởi động: log từng giai đoạn (TEST-159), bắt bù việc đang giao (TEST-158) | [agent-runner-startup.md](agent-runner-startup.md) |
| Lệnh CLI (`doctor` / `start` / `run` / `report` / `usage push` / `cleanup` / build) + quy tắc git (TEST-46) | [agent-runner-commands.md](agent-runner-commands.md) |
| Phần đã làm sau TEST-44 + việc còn lại | [agent-runner-backlog.md](agent-runner-backlog.md) |
| Worktree / mode `in_place` (commit thẳng vào nhánh đang checkout, push nhánh đó, không PR), Bàn giao, nhánh từ origin | [agent-runner-workspace.md](agent-runner-workspace.md) · nối phiên `--resume`, bàn giao, ảnh kết quả (TEST-142): [agent-runner-workspace-resume.md](agent-runner-workspace-resume.md) |
| Một agent làm nhiều dự án — `projects` gắn repo / nhánh gốc / mode theo dự án (TEST-200) | [agent-runner-projects.md](agent-runner-projects.md) |
| Dự án nhiều repo (`repos`: BE / FE / APP, chung nhánh gốc, `doctor` từng repo — một repo lỗi thì tắt cả dự án; worktree / in_place / theo dõi / dọn dẹp theo từng repo — TEST-268..271) | [agent-runner-multi-repo.md](agent-runner-multi-repo.md) · mode in_place, bot theo dõi / chờ commit / dọn dẹp (TEST-270, 271): [agent-runner-multi-repo-inplace.md](agent-runner-multi-repo-inplace.md) |
| Tin `chat_mention` / `meeting_turn` (người thật @nhắc bot trong chat, tới lượt nói trong cuộc họp → phiên ngắn chỉ có tool MCP; đang họp thì việc chờ) | [agent-runner-events.md](agent-runner-events.md) |
| Bước của người theo dõi khi việc vào cột (job `follow`, thay review / deploy) | [agent-runner-follow.md](agent-runner-follow.md) · prompt, quy tắc cứng, bình luận chi phí sau phiên (`actedOnTask`): [agent-runner-follow-prompt.md](agent-runner-follow-prompt.md) · chờ commit của người làm có trên origin (TEST-225): [agent-runner-follow-commits.md](agent-runner-follow-commits.md) · một thư mục review riêng cho mọi việc (workspace `review`): [agent-runner-follow-review.md](agent-runner-follow-review.md) |
| MCP thêm (Stitch) | [agent-runner-mcp-extra.md](agent-runner-mcp-extra.md) |
| Model thật agent dùng (log, bình luận chi phí, `doctor` chạy thử, `report` theo model) | [agent-runner-model.md](agent-runner-model.md) |
| Sự kiện "agent đang làm gì" cho người xem trực tiếp trong 3D | [agent-runner-activity.md](agent-runner-activity.md) |
| Gửi chi phí / token mỗi phiên lên OfficeHub (`/mcp/usage`, `usage push` gửi bù) | [agent-runner-usage.md](agent-runner-usage.md) |
| CLI hết hạn mức AI (usage limit): nhận diện theo adapter, agent tạm nghỉ tới giờ mở lại, job tự xếp lại, nút Chạy lại ngay | [agent-runner-usage-limit.md](agent-runner-usage-limit.md) |
| Giao diện web cục bộ (`start --ui` / `ui`, `127.0.0.1:7420`): tổng quan, job (dừng / huỷ / chạy ngay), sự kiện trực tiếp, sửa `agents.yaml` (kiểm + sao lưu), doctor, chi phí, dọn dẹp — TEST-296 | [agent-runner-ui.md](agent-runner-ui.md) |
| Dọn dữ liệu việc đã Xong khỏi máy (tin Telegram `task_closed` → dọn ngay; worktree + nhánh local, transcript CLI, thư mục chạy, log job; chỉ khi đã có trên origin + cloud; `start` mỗi 6 giờ + lệnh `cleanup --dry-run`, `runner.cleanup` — TEST-247) | [agent-runner-cleanup.md](agent-runner-cleanup.md) |
| Transcript phiên lên cloud + khôi phục lười | [agent-transcripts.md](agent-transcripts.md) · xem nhanh trên web: [agent-transcripts-viewer.md](agent-transcripts-viewer.md) |
| Cấu trúc mã | [agent-runner-code.md](agent-runner-code.md) · quy tắc viết mã (format, HubEndpoint, registry, Sessions, migration): [agent-runner-code-rules.md](agent-runner-code-rules.md) |
| Thêm adapter cho CLI mới | [agent-runner-adapters.md](agent-runner-adapters.md) |
| Adapter `codex` (OpenAI Codex CLI) · `antigravity` (Antigravity CLI `agy`, MCP qua cầu nối `mcp-bridge` — TEST-201) · `cursor` (Cursor CLI `agent`, MCP trong `<home>/.cursor/mcp.json` — TEST-202) | [agent-runner-codex.md](agent-runner-codex.md) · [agent-runner-antigravity.md](agent-runner-antigravity.md) · [agent-runner-cursor.md](agent-runner-cursor.md) |
