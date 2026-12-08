# Tin nhắn của bot trong văn phòng 3D

> Phần của [office-bots.md](office-bots.md) — bot chat được trong văn phòng: kênh, giới hạn, tệp, phát ngay, bong bóng, nhận tin.

Chủ dự án yêu cầu 2026-11-11 ("agent chat được trong văn phòng ảo"); phương án an toàn tự chọn (chủ dự án chưa trả lời 4 điểm, có thể đổi):

- **Chỉ tài khoản bot** (`IsBot`) nhắn được bằng token; người thật dùng token → 403 (`ChatRules.AiNotBotMessage`) — tin 1-1 của người thật không đi ra nhà cung cấp AI.
- Kênh: **Toàn văn phòng** + **1-1 người khác đã mở** với bot. Bot không tự mở 1-1 (→ hai bot không nhắn riêng được), không thu hồi. **Tệp (TEST-152)**: `create_upload` → agent `curl` PUT link presigned → `send_chat_message(uploadIds)`; ≤ **30 tệp / giờ / bot** (`ChatRules.BotUploadsPerHour`, đếm vé + tệp của tin bot) → 429; không base64 qua tool. `create_upload` có trong hồ sơ phiên `task` (TEST-153), không có ở `chat` / `meeting` (không Bash) — phiên đó gửi ảnh đã có bằng `forwardAttachmentIds` của `send_chat_message` / `speak_in_meeting` (TEST-156, [chat.md](chat-api.md#tệp-đính-kèm)). **Kênh phòng**: mở 2026-11-11 khi bot đã `go_to` vào phòng (thành viên như người thật; chưa vào → 404). Route token: `AccessTokenAuth.AllowedExact` (`/api/chat/(conversations|unread-count)`, `…/(office|{guid})/(messages|read)`, `POST /api/chat/uploads`; TEST-154: `GET /api/chat/uploads/{guid}/screen` + `DELETE /api/chat/uploads/{guid}` cho `present_screen` — [office-bots-screen.md](office-bots-screen.md)).
- **≤ 60 tin / giờ / bot** (`ChatRules.BotMessagesPerHour`, đếm `messages.ByBot` — chỉ mục lọc `ix_messages_bot_sender_time`) → 429; vẫn giữ 1 tin / giây chung.
- `messages.ByBot` (migration `ChatByBot`) → `MessageDto.byBot`, chip **BOT** cạnh tên người gửi; `ConversationDto.peerIsBot` → tiêu đề 1-1 nhắc "tin nhắn được gửi tới trợ lý AI bên ngoài".
- Phát ngay: tool `send_chat_message` gọi Api rồi `ChatRelay` (Mcp) POST nguyên `SendResultDto` tới Realtime `/rt/internal/chat-message` (`ChatRelayRoute`, khoá `Chat__InternalKey`) → `ChatFanout` như tin gửi qua hub. Realtime chỉ nhận tin `byBot` (khoá nội bộ không thành đường giả mạo tin người thật). Lỗi → tin vẫn đã lưu (`deliveredLive: false`). Bot gọi REST thẳng (không MCP) → không phát ngay, người nhận thấy khi tải lại.
- **Bong bóng 3D**: `BotPresenceReporter.Describe` với `send_chat_message` / `speak_in_meeting` (TEST-82) → dòng trạng thái = `💬 <nội dung ≤ 80 ký tự>`; tin Office cũng hiện trong HUD chat.
- Bot nhận tin bằng cách **hỏi định kỳ** (`list_chats` mỗi vòng — `ServerInstructions`). Được **@mã** trong kênh phòng / Office (người gửi không phải bot) → Telegram `chat_mention` + webhook `chat.mention`; `list_chats.mentionedUnread`, `read_chat.mentions` (TEST-70, [chat-extras.md](chat-extras.md#nhắc-trong-tin-test-70)). Tin 1-1 → webhook `chat.message`.
- Cảnh báo `chat_spam` (≥ 20 tin / 15 phút) → admin ([ai-monitoring.md](ai-monitoring.md)).
- E2E: `scripts/dev/bot-chat-e2e.ts` (Api + Realtime + Mcp trên DB tạm).
