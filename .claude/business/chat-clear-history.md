# Tin nhắn: xoá lịch sử trò chuyện (TEST-287)

> Phần của [chat.md](chat.md) · ngăn cài đặt: [chat-settings.md](chat-settings.md). Code: `Domain/ChatHistoryRules.cs`, `Infrastructure/ChatHistory.cs`,
> `ChatStore.AfterClear`, route trong `Features/ConversationSettingsEndpoints.cs` (module Chat); Realtime `ChatHub.ClearConversation`,
> `ChatFanout.PublishClearedAsync`; FE `conversation-settings/`, `chat-provider/` (`onConversationCleared`), `utils/cache.ts` (`applyClear`).

Chủ dự án chốt 2026-12-10 (đừng hỏi lại): xoá **mềm** theo mốc, áp dụng cho **mọi thành viên** của hội thoại — sau khi xoá chỉ hiện tin gửi sau mốc.
Không xoá dòng tin / tệp / file S3 (khôi phục được bằng DB: đặt lại `ClearedSeq`). Hội thoại vẫn nằm trong danh sách.

## Quyền (kiểm ở back-end)

| Loại | Ai được xoá |
| --- | --- |
| 1-1 | một trong hai người |
| Nhóm | chỉ chủ nhóm (`OwnerId`, TEST-286) — nhóm không còn chủ thì không ai xoá được |
| Kênh phòng / Toàn văn phòng | HR (`user.IsHr()` = Admin / HR) |

Không xem được hội thoại (người thứ ba của 1-1, người ngoài nhóm / kênh phòng — kể cả HR) → **404**; xem được nhưng không có quyền → **403**.
Token AI → 403 (route không nằm trong allowlist `AccessTokenAuth`). `ConversationDto.canClear` = kết quả bảng trên cho người gọi (token AI luôn false);
FE chỉ hiện nút khi `canClear`, đổi chủ nhóm (`ConversationUpdated`) → tải lại danh sách để lấy `canClear` mới.

## API

`DELETE /api/chat/conversations/{id}/messages` (`id` = Guid / `office` / `room:<id>`):

- Postgres: transaction + khoá dòng hội thoại `FOR UPDATE` (hai người xoá cùng lúc không ghi hai mốc). `ClearedSeq` = `Seq` lớn nhất của hội thoại
  (≥ `LastSeq`), `ClearedAt` = giờ server (`TimeProvider`), `ClearedBy`.
- Ghi tin hệ thống "X đã xoá lịch sử trò chuyện" (`SenderId` rỗng, seq > mốc nên vẫn hiện, thành dòng xem trước); người xoá được đánh dấu đã đọc tới tin đó.
- Kết quả `200 {conversationId, conversationType, roomId, roomName, clearedSeq, message, recipients}` (`recipients` null = Toàn văn phòng).
- Sau mốc chưa có tin nào của người (chỉ tin hệ thống hoặc hội thoại trống) → **204**, không làm gì (gọi lại không sinh thêm tin hệ thống).

## Lọc theo mốc — một chỗ

`ChatStore.AfterClear(db, q)` giữ tin `Seq > ClearedSeq` của hội thoại chứa nó (`EXISTS` theo khoá chính). Mọi đường đọc đi qua đây
(`Visible()`, `MessagesWithDetails()`): danh sách tin, `/search`, `/library` (cả 3 kho), chưa đọc + `mentionedUnread`, `/unread-count`,
`/attachments/{id}/url` · `/attachments/{id}` · `/preview` (tin trước mốc → 404), chuyển tiếp `forwardAttachmentIds` (→ 400), sửa / cảm xúc /
thu hồi tin trước mốc (→ 404). Chỉ kiểm trùng `clientId` khi gửi lại là không lọc (khoá duy nhất). MCP `read_chat` / `list_chats` /
`view_attachment` gọi cùng API nên tự lọc — không thêm / đổi tool.

## Realtime + giao diện

- Hub `ClearConversation(conversationId)` → gọi route bằng cookie kết nối → phát `ConversationCleared(conversationId, clearedSeq)` rồi tin hệ thống
  (`Message`) tới thành viên (Office: mọi kết nối chat; người thao tác luôn nhận). Trả `clearedSeq` (null = 204). HUD chat 3D không đổi.
- FE: `applyClear` bỏ khỏi cache tin `seq ≤ clearedSeq` (cả cache bí danh `office` / `room:<id>`), không còn "tải tin cũ hơn"; ghi mốc trong phiên
  để lượt tải tin đang chạy không đưa tin cũ trở lại. Làm mới kho media, danh sách hội thoại (dòng xem trước), số chưa đọc. Hub chưa nối → REST rồi tự áp.
- Ngăn cài đặt: nút **"Xoá lịch sử trò chuyện"** (đỏ) trong khối thao tác cuối ngăn, trên "Rời nhóm"; hộp xác nhận ghi rõ "Xoá với mọi thành viên,
  không hoàn tác được trên giao diện".

## Test

`OfficeHub.Modules.Chat.Tests/ChatClearHistoryTests.cs` (bảng quyền, mốc + tin hệ thống, idempotent, mọi đường đọc qua `AfterClear`),
`OfficeHub.Realtime.Tests/ChatRoutingTests` (`ClearedMessage`). e2e DB + S3 tạm: phần "TEST-287" của `scripts/dev/chat-settings-e2e.ts`.
