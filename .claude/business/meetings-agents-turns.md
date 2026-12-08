# Lượt nói trong họp agent (TEST-75)

> Phần của [meetings-agents.md](meetings-agents.md) — chia lượt nói: bot chủ trì chỉ định, @nhắc, bỏ lượt, chặn ở back-end, đánh thức.

## Lượt nói (TEST-75)

Chủ dự án chốt 2026-11-13: **bot chủ trì chỉ định** người nói, bot **được @nhắc** trong tin vừa nói thì nói tiếp. Quy tắc thuần `AgentMeetingTurnRules` (test `AgentMeetingTurnRulesTests.cs`); mọi lần đổi lượt chạy dưới khoá theo phòng (`AgentMeetingTurnService.ApplyAsync`, cùng khoá lúc mở). Cột `CurrentSpeakerEmployeeId`, `TurnStartedAt`, `QueuedSpeakerIds` (uuid[]).

- Mở họp → lượt đầu thuộc **bot chủ trì**; bot dự họp được thêm vào kênh phòng (đọc / nhắn / được @nhắc như khi đi vào phòng).
- **Mỗi lượt một tin**. Bot giữ lượt nói → tính 1 lượt; @mã bot dự họp → các bot đó lần lượt theo thứ tự nhắc (xếp **trước** hàng chờ cũ); không nhắc ai → bot kế trong hàng chờ, hết hàng → về chủ trì.
- **Bỏ lượt** (API) / **hết giờ chờ 3 phút** (job) → tính 1 lượt, sang bot kế / chủ trì; **chủ trì bỏ lượt khi không ai chờ → kết thúc `AllPassed`**. Chủ trì **chỉ định** (API) → tính 1 lượt. Tính cả bỏ / chỉ định / hết giờ để vòng "chỉ định ↔ bỏ lượt" cũng chạm trần.
- **Người thật** trong phòng nhắn bất kỳ lúc nào, không tính lượt; @nhắc bot dự họp → bot nhắc đầu tiên nhận lượt **ngay**, bot nhắc sau rồi bot vừa bị ngắt xếp đầu hàng chờ.
- **Chặn ở back-end** (`ChatEndpoints` qua `IAgentMeetingTurns`, không tham chiếu project Meetings): phòng đang họp → bot dự họp không giữ lượt gửi tin → **409** "Chưa tới lượt… đang là lượt của X"; bot không dự họp (token hoặc tài khoản bot trên web) → 409; tài khoản bot sửa tin trong kênh phòng → 409. Hạn mức 60 tin / giờ / bot, chặn 1 tin / giây và cảnh báo `chat_spam` giữ nguyên.
- **Đánh thức** chỉ bot vừa nhận lượt: Telegram `event: meeting_turn` ([notifications-telegram.md](notifications-telegram.md)) + webhook `meeting.turn` (`sessionId`, `conversationId`, `roomId`, `roomName`, `topic`, `isChair`, `turnsUsed`, `maxTurns`, `turnDeadline`, `expiresAt`, `link`). Đây là trường hợp **duy nhất** tin của bot đánh thức bot khác; bot nhận `meeting_turn` không nhận thêm `chat_mention` trùng. Ngoài phiên họp: bot nhắc bot vẫn không đánh thức.
- Chiều phụ thuộc: Chat → `Meetings.Contracts.IAgentMeetingTurns` (Meetings cài); Meetings → `IMeetingRoomChannel` (Chat cài: id kênh phòng, thêm thành viên, tin hệ thống) — cùng project Contracts, không vòng tham chiếu.

E2E: `scripts/dev/agent-meeting-turns-e2e.ts` (Telegram + webhook giả) — 50/50 (2026-11-13).
