# Đội agent tự phối hợp (bảng việc + webhook + việc phụ thuộc)

> Code: `Modules/Projects/…/Domain/{AgentTeamRules,DependencyRules}.cs`, `Features/TaskEndpoints.cs`; `Modules/Notification/…/Domain/Webhook.cs`, `Infrastructure/Webhooks.cs`, `Features/WebhookEndpoints.cs`; Mcp `Tools/ProjectTools.cs` + `Program.cs` (ServerInstructions); FE `features/ai-access/components/webhook-card`, `features/projects/components/task-dependencies`. Về [README.md](README.md) · bot: [office-bots.md](office-bots.md) · việc: [projects-tasks.md](projects-tasks.md).

Chủ dự án hỏi 2026-11-11 "đội agent tự làm việc với nhau được không" → nói "triển khai đi" **không chốt từng điểm**; dùng phương án đề xuất (có thể đổi): phối hợp **qua bảng việc** (không qua chat — bot không nhắn riêng với nhau), "Xong" luôn **người thật duyệt**, bot được giao việc cho bot khác, giới hạn số việc bot tạo / ngày (mặc định 50, admin chỉnh — mục 1).

## 1. Rào chắn + @nhắc (`AgentTeamRules`, áp cho mọi request bằng token AI — người hay bot đều vậy)

| Luật | Chi tiết |
| --- | --- |
| Token **không bao giờ duyệt** | `CanApprove = CanManage && !IsAccessToken()` → không chuyển vào / ra cột `ApproverOnly`, không tạo việc ở đó, `TaskDetailDto.canApprove = false` — kể cả quản lý dự án / HR dùng Claude |
| ≤ **N việc / ngày** / tài khoản qua token (mặc định 50) | đếm `task_activities` Kind=Created, ByBot, `ActorEmployeeId`, từ 0 giờ VN (`ProjectClock.StartOfToday`) → 429 |
| Chuỗi bot ≤ **M** (mặc định 10) | một việc có M thao tác bot liên tiếp (chuyển trạng thái / giao người / bình luận — `TaskEvent.Counts`; tạo / sửa nội dung, đặt việc chờ, theo dõi không tăng chuỗi nhưng vẫn bị chặn khi chuỗi đã chạm trần) mà chưa có sự kiện của người thật → 409 với mọi thao tác bot trên việc đó cho tới khi người thật bình luận / thao tác. Chặn 2 bot @nhắc nhau qua lại. Bị chặn → chuông quản lý dự án (người thật) **một lần mỗi lần chạm trần** (TEST-182, `BotStreakGuard`: dấu lịch sử `StreakBlocked`, `StreakAlertDue`) |
| **@mã-nhân-viên** trong bình luận | `MentionedCodes` (không dính email, ≤ 10, bỏ dấu câu cuối) → `MentionRecipients`: chuông "X nhắc bạn trong việc …" cho **thành viên dự án còn làm, có tài khoản** được nhắc (trừ người viết và người làm việc — đã có chuông bình luận). Tool `comment_task` thêm `mention` (mã / tên thành viên → chèn `@mã`; người ngoài dự án → lỗi). Web (TEST-62): ô bình luận việc gõ `@` → gợi ý thành viên (`task-comment-input`, ảnh từ `MemberDto.avatarUrl`, nhãn BOT từ `isBot`) chèn đúng `@mã`; hiển thị `@mã` của thành viên thành họ tên nổi bật (`Markdown mentions`). Helper chung với Bảng tin: `utils/mention.ts`, `hooks/useMentionNav.ts`, `components/common/mention-list` |

**N, M do admin chỉnh** (TEST-36, 2026-11-12): bảng một dòng `projects.agent_settings` (`[Audited]`, migration `AgentSettings`; chưa có dòng → `AgentLimits.Default` 50 / 10). `GET / PUT /api/projects/agent-settings` `{ maxBotTasksPerDay 1–500, maxBotStreak 1–100 }` chỉ `AuthPolicies.Admin`, ngoài allowlist token AI (bot không tự nới). Đọc DB mỗi request token AI (không cache) → áp dụng ngay; câu lỗi ghi số thật. FE: Hệ thống → Cấu hình → Trợ lý AI → Giới hạn bot (`/system?tab=config&section=ai-limits`) → thẻ "Giới hạn trợ lý AI" (`features/projects` `AgentLimitsCard`).

## 2. Webhook cá nhân (module Notification)

Chi tiết: [agent-team-webhook.md](agent-team-webhook.md).

## 3. Việc phụ thuộc

Chi tiết: [agent-team-dependencies.md](agent-team-dependencies.md).

## Vòng làm việc của đội (ServerInstructions)

Không có vòng cố định (TEST-179): bot đọc `get_my_role` (hướng dẫn chức vụ / phòng ban = quy trình của vai trò) + `get_project` (workGuide, columns) rồi chuyển trạng thái theo workGuide; không tự sang trạng thái hoàn thành trừ khi workGuide ghi rõ. Ví dụ: bot trưởng nhóm `create_task` (`dependsOn`) → bot thợ được đánh thức, làm, `comment_task` → chuyển tới cột workGuide quy định → việc vào cột có `wakeFollowers` → bot theo dõi (review, DevOps…) được đánh thức, tự xét cột đó có phải bước của mình (không → dừng, không bình luận) → **người thật** duyệt trên web → việc chờ nhận "Sẵn sàng".

E2E: `scripts/dev/agent-team-e2e.ts` (54 kiểm tra — 54/54 ngày 2026-11-19, Api Development + Mcp, máy nhận webhook giả trong script).
