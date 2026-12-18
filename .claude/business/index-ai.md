# Nghiệp vụ — AI & bot: MCP, giám sát / mức dùng AI, bot trong 3D, họp agent, đội agent

> Một phần mục lục [README.md](README.md). Bộ điều phối `agent-runner/`: [index-agent-runner.md](index-agent-runner.md). Chỉ mở file của module cần cho task.

| Khi sửa | Đọc |
| --- | --- |
| Kết nối AI (MCP): tool cho Claude / Cursor / Codex, số lượng tool | [mcp.md](mcp.md) · bảng tool theo nhóm [mcp-tools.md](mcp-tools.md) · chi tiết nhóm Dự án / Sổ tay / Tài liệu / Quản lý–HR: [mcp-tools-projects.md](mcp-tools-projects.md) · Code Mode `?codemode=1` (`search_tools` + `execute` sandbox JS chỉ gọi tool đọc, TEST-272): [mcp-codemode.md](mcp-codemode.md) |
| Webhook nhận dữ liệu: danh mục endpoint nhận dữ liệu ngoài phiên đăng nhập (`AllowAnonymous`, `/internal`, `/rt/internal`, `/mcp/*`), màn hình `/webhooks` (chỉ admin), luật 10 (TEST-326) | [webhooks.md](webhooks.md) |
| Token truy cập AI (`ohk_…`), xác thực, danh sách route cho phép `IsAllowed` | [mcp-tokens.md](mcp-tokens.md) |
| Hồ sơ tool MCP theo loại phiên (`?profile=chat\|meeting\|task`, TEST-143) | [mcp-profiles.md](mcp-profiles.md) |
| Kết nối AI: OAuth 2.1 (DCR, PKCE, refresh), nhật ký AI (Audit), HR thu hồi, giới hạn / công tắc tắt | [mcp-oauth.md](mcp-oauth.md) · thiết bị · IP của kết nối / nhật ký (User-Agent, TEST-290): [ai-device.md](ai-device.md) |
| Giám sát agent / bot: nội dung lệnh ghi (7 ngày), cảnh báo bất thường gửi admin | [ai-monitoring.md](ai-monitoring.md) |
| Mức dùng AI theo phiên agent (token / chi phí): runner gửi, API ngày / tháng / năm theo model | [ai-usage.md](ai-usage.md) · giao diện tab "Mức dùng AI" ở Kết nối AI + thẻ Hồ sơ (TEST-136): [ai-usage-ui.md](ai-usage-ui.md) |
| Đội agent tự phối hợp: rào chắn (không duyệt qua token, giới hạn việc / ngày + chuỗi bot do admin đặt), @nhắc | [agent-team.md](agent-team.md) · webhook cá nhân "đánh thức agent": [agent-team-webhook.md](agent-team-webhook.md) · việc phụ thuộc (`task_dependencies`, `DependencyRules`): [agent-team-dependencies.md](agent-team-dependencies.md) |

## Bot trong văn phòng 3D

| Khi sửa | Đọc |
| --- | --- |
| Bot (agent AI qua MCP) hiện trong văn phòng 3D: cờ tài khoản `IsBot`, online 5 phút, xếp bàn theo khu, `BotStatus`, đi lại `go_to` | [office-bots.md](office-bots.md) |
| Bot nhắn tin trong văn phòng 3D (kênh, giới hạn 60 tin / giờ, tệp, phát ngay) | [office-bots-chat.md](office-bots-chat.md) |
| Bot chiếu ảnh màn hình đang làm việc / tài liệu lên TV phòng họp (`present_screen`) | [office-bots-screen.md](office-bots-screen.md) |
| Luồng "agent đang làm gì" (xem trực tiếp lệnh, diff, suy nghĩ): hợp đồng `BotActivityEvent`, nguồn runner (`/mcp/activity`) / tool MCP, giới hạn + mặc định chưa chốt, e2e | [office-bots-activity.md](office-bots-activity.md) · cửa vào, đệm RAM 200 sự kiện / phiên, hub `WatchBot` chỉ trong phạm vi nghe được: [office-bots-activity-hub.md](office-bots-activity-hub.md) |
| FE bấm vào bot trong 3D để xem (chọn bot, phạm vi nghe, hook `use-bot-watch`) | [office-bots-watch.md](office-bots-watch.md) · bảng "Màn hình của bot" (terminal, diff, suy nghĩ, lời agent; kéo / đổi cỡ, `data-testid`): [office-bots-watch-panel.md](office-bots-watch-panel.md) · tab "File đã sửa": [office-bots-watch-files.md](office-bots-watch-files.md) · trạng thái kết nối / chờ / rảnh: [office-bots-watch-states.md](office-bots-watch-states.md) |
| Bot đang làm → ngồi bàn, rảnh → Khu nghỉ / Pantry; agent-runner báo trạng thái (`/mcp/presence`) hoặc theo việc bot vừa thao tác (15 phút, cột nào cũng tính) | [office-bots-work.md](office-bots-work.md) · phía agent-runner (`presence.ts`) + kiểm thử: [office-bots-work-runner.md](office-bots-work-runner.md) |
| Bot cần chú ý: lỗi job (runner báo `error`) / việc chờ người duyệt, trả lời (`/api/projects/internal/bot-waiting`) → không ra Khu nghỉ, bong bóng ⚠ / ⏳, hub `BotAlert` | [office-bots-attention.md](office-bots-attention.md) · giao diện FE (store, 3D, bản đồ nhỏ, thanh trạng thái): [office-bots-attention-fe.md](office-bots-attention-fe.md) |
| Phiên họp agent trong phòng họp (người thật mở / dừng, bot chủ trì, trần lượt / phút, job hết giờ) | [meetings-agents.md](meetings-agents.md) · chia lượt nói, `meeting_turn`, @nhắc, bỏ lượt, chặn 409 (TEST-75): [meetings-agents-turns.md](meetings-agents-turns.md) |
| Họp agent: tool MCP `get_my_meeting`, `speak_in_meeting`, `pass_turn`, `assign_turn` (TEST-82) · giao diện "Họp với AI": nút mở, thanh trạng thái lượt / dừng, thẻ cấu hình trần (TEST-83) · văn phòng 3D: bot đi vào phòng họp, bong bóng lượt nói, bảng phòng "Đang họp với AI" (TEST-76) | [meetings-agents-mcp.md](meetings-agents-mcp.md) · [meetings-agents-ui.md](meetings-agents-ui.md) · [meetings-agents-3d.md](meetings-agents-3d.md) |
