# Phiên họp agent trong phòng họp (module Meetings)

> Nguồn sự thật là code: `backend/src/Modules/Meetings/` (`Domain/AgentMeeting.cs`, `Features/AgentMeetingEndpoints.cs`, `Infrastructure/AgentMeetingExpiryJob.cs`, `Infrastructure/AgentMeetingTurnService.cs`, hợp đồng `OfficeHub.Modules.Meetings.Contracts`). Về [README.md](README.md) · đặt phòng: [meetings.md](meetings.md) · bot trong 3D: [office-bots.md](office-bots.md).

Chủ dự án chốt 2026-11-13 (chuỗi TEST-74..78 "Họp agent"): nhiều agent nghiệp vụ trao đổi với nhau **trong phiên họp** ở phòng họp. Ngoài phiên họp giữ luật cũ: bot không trả lời bot.
TEST-74 làm phần nền (bảng, API mở / dừng / xem, trần, job hết giờ). TEST-75 chia lượt nói (mục [Lượt nói](meetings-agents-turns.md)); TEST-82 tool MCP ([meetings-agents-mcp.md](meetings-agents-mcp.md)), 3D TEST-76 ([meetings-agents-3d.md](meetings-agents-3d.md): bot đi vào phòng, bong bóng lượt, bảng phòng), giao diện TEST-83 ([meetings-agents-ui.md](meetings-agents-ui.md): nút "Họp với AI", thanh trạng thái, thẻ cấu hình, `GET /agent-bots`, tin hệ thống mở họp, người mở vào kênh phòng).

- **Chỉ người thật mở và dừng.** Token AI (người hay bot) gọi mở / dừng → 403 (route ngoài allowlist `AccessTokenAuth`, endpoint còn tự kiểm `IsAccessToken()`); tài khoản bot đăng nhập web cũng 403 khi mở. Người mở cần hồ sơ nhân viên (409 nếu không).
- **Dừng**: người mở hoặc HR / admin (`IsHr`). Phiên đã kết thúc → 409.
- **Mỗi phòng tối đa một phiên Đang họp**: `pg_advisory_xact_lock(hashtext('meetings:agent:' + roomId))` rồi kiểm tra → 409 kèm chủ đề + người mở; chốt chặn cuối là index unique một phần `ux_agent_sessions_room_active`. Phiên trong phòng đã quá trần mà job chưa đóng → đóng luôn (`TimeLimit`) rồi mở phiên mới.
- **Bot dự** (`AgentMeetingRules.ValidateOpen`, test `tests/OfficeHub.Modules.Meetings.Tests/AgentMeetingRulesTests.cs`): 2 ≤ số bot ≤ 8 (bỏ trùng); mỗi bot là nhân viên còn làm, có tài khoản đang hoạt động gắn cờ `IsBot` (tra qua `Organization.Contracts.IEmployeeDirectory` + `Identity.Contracts.IAccountService`, không JOIN chéo schema); bot chủ trì nằm trong danh sách; chủ đề bắt buộc, ≤ 300 ký tự; phòng = `rooms[kind = meeting]`.
- **Trần**: mặc định **30 lượt phát biểu (lượt của bot chủ trì cũng tính) hoặc 30 phút**. Admin chỉnh (2..200 lượt, 5..240 phút); **chụp lại vào phiên lúc mở** — đổi cài đặt không ảnh hưởng phiên đang họp. `AgentMeetingRules.LimitReached`: lượt trước, rồi thời gian.
- **Job** `AgentMeetingExpiryJob` (`meetings.agent-expiry`, mỗi phút, trang Hệ thống → Vận hành): kết thúc phiên quá trần (`TimeLimit`, không ghi người dừng); bot giữ lượt quá 3 phút → coi như bỏ lượt.
- **Lý do kết thúc**: `Stopped` (người dừng, ghi `EndedByName`) · `TurnLimit` · `TimeLimit` · `AllPassed` (chủ trì bỏ lượt, không ai chờ — "không còn ai phát biểu"). Mọi lần kết thúc → **tin hệ thống** trong kênh phòng (người gửi `OfficeHub`, `SenderId` rỗng; chỉ lưu DB, chưa phát realtime — người đang mở kênh thấy khi tải lại / `read_chat`).

## Endpoint (`/api/meetings`, đăng nhập)

| Method | Path | Ghi chú |
| --- | --- | --- |
| GET | `/sessions?roomId=&active=true` | Mới nhất trước, ≤ 50. Người thật (cookie) thấy mọi phiên; **token AI chỉ thấy phiên mình là bot dự** |
| GET | `/sessions/{id}` | Như trên; không dự → 404 |
| POST | `/sessions` | `{ roomId, topic, chairEmployeeId, botIds }` → **200** + phiên (`status`, `bots[]` chủ trì đầu, `maxTurns`, `maxMinutes`, `expiresAt`, `canStop`). Người thật, cookie |
| POST | `/sessions/{id}/stop` | Người mở / HR / admin, cookie |
| GET / PUT | `/agent-settings` | `{ maxTurns, maxMinutes }` + mặc định / khoảng cho phép, `isDefault`. **Chỉ `AuthPolicies.Admin`**, ngoài allowlist token AI; `[Audited]` |
| GET | `/sessions/mine` | **TEST-82** — phiên Đang họp tài khoản bot gọi đang dự: `{ session, conversationId, isChair, attendees[] }` (attendee: mã, tên, phòng ban, chức vụ, `isSpeaking`, `queuePosition`); không dự → `session = null`. Không phải tài khoản bot → 403 |
| POST | `/sessions/{id}/pass` | **Bot dự họp đang giữ lượt** bỏ lượt (token AI được — allowlist). Không giữ lượt / phiên đã kết thúc → 409; không dự → 404 |
| POST | `/sessions/{id}/assign` | `{ employeeId }` — **bot chủ trì đang giữ lượt** chỉ định bot dự họp khác nói kế. Tự chỉ định / bot ngoài họp / không phải chủ trì / không giữ lượt → 409 |

**Nội bộ (không đăng nhập)** — `GET /api/meetings/internal/live` (`Features/AgentMeetingLiveEndpoints.cs`, TEST-76): Realtime (`AgentMeetingWatch`) hỏi **mỗi 3 giây** bằng header khoá `Chat__RealtimeToApiKey` (trống = `Chat__InternalKey`), sai / thiếu → 401; nginx chặn `/api/meetings/internal/` từ ngoài. Trả các phiên Đang họp chưa chạm trần + bot dự họp (chủ trì đầu) để bot 3D đi vào phòng họp — chi tiết [meetings-agents-3d.md](meetings-agents-3d.md).

`pass` / `assign` / `mine`: tài khoản không phải bot (token AI của người thật hay cookie) → **403** trước mọi kiểm tra khác.
DTO phiên có thêm `currentSpeakerEmployeeId`, `turnDeadline` (quá giờ này chưa nói = bỏ lượt), `isMyTurn` (người gọi đang giữ lượt); `bots[]` có `isSpeaking`, `queuePosition` (1 = kế tiếp).
Enum trả dạng chữ (`Active` / `Ended`, `Stopped` …). Allowlist token AI cho Meetings giờ liệt kê từng nhánh GET (`/rooms`, `/bookings`, `/sessions`) thay cho cả tiền tố `/api/meetings` — để `/agent-settings` không lọt.

E2E: `scripts/dev/agent-meeting-e2e.ts` ([../e2e.md](../architecture/e2e.md)); cả chuỗi xuyên Api + Realtime + Mcp (Telegram + webhook giả, hub 3D): `agent-meeting-full-e2e.ts` (TEST-85).

## Chi tiết

- [meetings-agents-turns.md](meetings-agents-turns.md) — Lượt nói (TEST-75): chủ trì chỉ định, @nhắc, bỏ lượt, chặn 409, đánh thức Telegram / webhook
