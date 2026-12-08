# Telegram: các sự kiện đánh thức

> Phần của [notifications-telegram.md](notifications-telegram.md) — khi nào gửi từng sự kiện (giao việc, trả lại, hết chờ, @nhắc, họp, hoàn thành) và định dạng tin.

## Khi nào gửi

`TaskEndpoints` (Projects) → `NotifyAssignedAsync` → `ITelegramWakeup.TaskAssignedAsync` (Notification.Contracts) mỗi khi tạo việc có người làm hoặc **đổi** người làm — mọi đường (web, token AI, MCP `create_task` / `update_task`) đều qua đây. Bỏ qua khi: người thao tác tự giao cho mình, kênh tắt / thiếu cấu hình, người nhận không phải bot / đã khoá. Sửa việc mà không đổi người → không gửi.

**Trả lại việc:** `NotifyMovedAsync` → `ITelegramWakeup.TaskReturnedAsync` khi việc lùi kèm lý do (`MoveNotice.Returned`, vd Review → Cần làm) và người làm là bot, không phải người thao tác. Tin `event: returned` (hàng đợi `Kind = task_returned`); runner kiểm tra lại việc qua MCP rồi làm lại, đọc lý do ở bình luận / chuông. Duyệt xong (Done) không gửi.

**Hết chờ (TEST-86, TEST-198, TEST-199):** việc trước vừa "đủ" — sang cột hoàn thành hoặc cột có tick "Việc sau được bắt đầu từ cột này" (`NotifyReadinessChangedAsync` → `NotifyUnblockedAsync`; đi tiếp Deploy → Xong không gửi lại; bị kéo lùi chỉ có chuông, không Telegram), sửa danh sách việc phải chờ, hoặc xoá việc đứng trước → `NotifyReadyAsync` (đúng chỗ phát chuông "Sẵn sàng"; thêm việc đã xong / vẫn còn chờ → không gửi) → `ITelegramWakeup.TaskReadyAsync` cho mỗi việc chờ nó mà nay hết chờ, **chỉ khi việc có người làm** và người làm không phải người thao tác. Việc chưa giao (chuông đi tới quản lý dự án) / còn chờ việc khác → không gửi. Tin `event: ready` (hàng đợi `Kind = task_ready`), cùng 4 trường như giao việc → runner hiện tại nhận ngay (kiểm tra lại việc qua MCP). Một lần chuyển Xong → mỗi việc hết chờ đúng một tin; việc trước bị mở lại rồi Xong lần nữa có thể gửi lại (runner có khoá theo `task_id`).

**Việc sang hoàn thành (TEST-247):** vào trạng thái hoàn thành từ trạng thái chưa xong → `TaskClosedAsync` cho bot người làm + bot theo dõi (kể cả người chuyển, dự án đóng), tin `event: task_closed` → runner dọn máy, không chạy agent — chi tiết [agent-runner-cleanup.md](agent-runner-cleanup.md).

**Được @nhắc (TEST-63):** `AddCommentAsync` → `ITelegramWakeup.TaskMentionedAsync` cho mỗi thành viên dự án được `@mã-NV` (`AgentTeamRules.MentionWakeTargets`): còn làm việc, có tài khoản, **không phải người viết** (bot tự nhắc mình → không gửi); **gồm cả người làm việc** (chuông bình luận không đánh thức agent). Người thật / bot đã khoá bị bỏ trong `TelegramWakeup` như các sự kiện khác. Tin `event: mentioned` + `comment_id` (hàng đợi `Kind = task_mentioned`). Bot nhắc bot vẫn bị chặn vòng lặp bởi `StreakErrorAsync` (bình luận bị 409 → không có tin).

**Được @nhắc trong chat (TEST-70):** `ChatEndpoints` (gửi / sửa tin ở Office / Room / Group) → `ITelegramWakeup.ChatMentionedAsync` cho mỗi người được nhắc (đã lọc thành viên, bỏ người gửi); bỏ hẳn khi người gửi là bot (chống vòng lặp). Tin `{"employee_code","event":"chat_mention","conversation_id","message_id"}` — **không** có task_id / nội dung (`TelegramRules.ChatWakeMessage`; hàng đợi `Kind = chat_mention`, `TaskId` trống). Agent đọc bằng MCP `read_chat`. **Runner** (TEST-81) kiểm tra lại bằng `list_chats` (còn tin nhắc chưa đọc) rồi mở phiên ngắn chỉ có tool MCP để trả lời — [agent-runner-events.md](agent-runner-events.md).

**Tới lượt nói trong họp agent (TEST-75):** `AgentMeetingTurnService` → `ITelegramWakeup.MeetingTurnAsync` chỉ cho bot vừa nhận lượt ([meetings-agents.md](meetings-agents-turns.md)). Tin `{"employee_code","event":"meeting_turn","session_id","conversation_id"}` (`TelegramRules.MeetingWakeMessage`; hàng đợi `Kind = meeting_turn`, `TaskId` trống) — không nội dung; agent đọc kênh phòng bằng `read_chat`. **Runner** (TEST-84) kiểm tra lại bằng `get_my_meeting` rồi mở phiên ngắn cho đúng một lượt nói — [agent-runner-events.md](agent-runner-events.md).

Tin = một dòng JSON (không nhắc bot, không có tên / mô tả việc / nội dung bình luận — agent tự đọc qua MCP):

```text
{"employee_code":"NV012","project_id":"…","task_id":"…","task_code":"TEST-35","event":"assigned"}
{"employee_code":"NV018","project_id":"…","task_id":"…","task_code":"TEST-75","event":"ready"}
{"employee_code":"NV018","project_id":"…","task_id":"…","task_code":"TEST-63","event":"mentioned","comment_id":"…"}
```

`event` = `assigned` / `returned` / `ready` / `mentioned` / `column_entered` / `task_closed` (hằng `TelegramRules.Assigned/Returned/Ready/Mentioned/ColumnEntered/Closed`; `column_entered` thêm `column_id` + `assignee_code`, gửi mỗi bot theo dõi (trừ người chuyển) khi việc vào cột có tick "Đánh thức bot theo dõi" — TEST-178, thay `review_requested` TEST-161 + `task_done` TEST-166, [projects-task-followers.md](projects-task-followers-wake.md)); tin cũ không có `event` = `assigned`. (`TelegramRules.WakeMessage`, test ở `TelegramRulesTests`.)
**Runner:** `agent-runner/` phân loại theo `event` ([agent-runner-events.md](agent-runner-events.md)): `column_entered` → job `follow` của bot theo dõi ([agent-runner-follow.md](agent-runner-follow.md)); `assigned` / `returned` / `ready` / `mentioned` → job việc (bỏ qua `comment_id`) — tin `mentioned` cho bot không phải người làm bị bỏ ("việc không còn giao cho agent này"); bot là người làm thì mở phiên làm việc bình thường. Xử lý riêng `mentioned` (chỉ trả lời bằng `comment_task`) do người thật sửa runner — xem [agent-runner.md](agent-runner.md#chưa-làm-bước-sau-của-test-44).
