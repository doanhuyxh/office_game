# Agent-runner: nối phiên (TEST-142)

> Phần của [agent-runner-workspace.md](agent-runner-workspace.md) — quy tắc chỉ `--resume` khi rẻ hơn, bàn giao, ảnh kết quả, máy mới / mất dữ liệu.

## Nối phiên (TEST-142)

- **Chỉ `--resume` khi rẻ hơn phiên mới** (`Runner.resumeFor`, mọi loại job): cùng agent, lần chạy trước cách ≤ `RESUME_MAX_GAP_MIN` = 10 phút (cache prompt còn sống — xa hơn thì nối phiên = ghi lại cả transcript cũ vào cache), transcript còn ở máy (adapter `claude`: `<HOME>/.claude/projects/<cwd, ký tự không phải chữ / số → "-">/<session>.jsonl`, thử cả đường dẫn thật; adapter `custom` chỉ xét thời gian), họp thêm trần `MEETING_RESUME_MAX` = 8 lượt nối liên tiếp (`task_sessions.resumes`). Không nối → log `mở phiên mới (lý do)`.
- Prompt việc: `resumed` (nối phiên, còn nhớ) → bỏ `get_my_role` / `get_project`, chỉ đọc bình luận mới; `continued` (phiên mới nhưng việc từng làm: worktree / nhánh local hoặc origin / phiên cũ) → "ĐÃ TỪNG LÀM": đọc mục **Bàn giao** gần nhất + `git log` / `git diff` của nhánh rồi làm tiếp.
- **Bàn giao**: bước 6 bắt bình luận kết quả (cả khi dừng giữa chừng) kết thúc bằng 3 dòng "Đã làm / Đang dở / Bước tiếp theo" — bộ nhớ của việc nằm trên OfficeHub, không cần transcript.
- **Ảnh kết quả** (TEST-156, `finish(w, shell)` ở `prompt/common.ts`): mode có repo → kết quả có giao diện thì chụp màn hình → `create_upload(target = task-comment)` → curl → `comment_task(uploadIds)`; mọi mode → ảnh người khác gửi đọc bằng `view_attachment`. Mode `none` chỉ MCP không có Bash nên không có bước tải ảnh lên (`builtin_tools: true` thì có). Link presigned trong lệnh curl bị che chữ ký (`X-Amz-Signature=***`) ở activity + transcript (`mask`, [agent-runner-activity.md](agent-runner-activity.md)).
- **Máy mới / mất dữ liệu**: `task_sessions` chỉ là cache (mất → phiên mới). Worktree: nhánh `agent/<nv>/<việc>` không có ở local nhưng có trên origin → `fetch` rồi tạo nhánh local từ `origin/<nhánh>` (`prepareWorktree` trả `existing: 'origin'`, log "lấy lại từ origin") — làm tiếp phần đã push, push sau đó là fast-forward. Trước TEST-142 runner tạo lại nhánh từ base → mất phần cũ và push bị hook chặn.
