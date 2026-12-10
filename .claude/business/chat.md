# Tin nhắn (module Chat)

> Nguồn sự thật là code: `backend/src/Modules/Chat/`, `backend/src/OfficeHub.Realtime/Chat/` + `Hubs/ChatHub.cs`, `frontend/src/features/chat/`. Về [README.md](README.md). Khung chat trong 3D (dùng chung component, TEST-126): [chat-office.md](chat-office.md) · e2e xuyên 3D ↔ `/chat`: `office-chat-full-e2e.ts` (TEST-128).

Chủ dự án chốt 2026-11-07 (đừng hỏi lại): chat ra ngoài 3D, **đồng bộ** với chat 3D, thêm chat 1-1; lưu **vĩnh viễn**, thu hồi = **xoá mềm**; admin / HR **không** đọc tin 1-1; tệp ở thư mục S3 riêng; chỉ badge + âm báo, **không chuông / email** (quyết định chống spam, vẫn giữ); **không** mở cho AI — *đổi 2026-11-11*: **tài khoản bot** được nhắn Toàn văn phòng + 1-1 người khác mở, nhãn BOT ([office-bots.md](office-bots-chat.md)); người thật dùng token vẫn 403. Có **push FCM** (chốt 2026-11-08) cho Direct / Room, không cho Office (trừ người được @nhắc — TEST-70) — [notifications-push.md](notifications-push.md).

## Kiến trúc

```text
Trình duyệt (/chat + HUD 3D) ──WS /rt/hub/chat──▶ Realtime (ChatHub: chuyển tiếp + phát) ──/api/chat/… (cookie người dùng)──▶ Api · module Chat (lưu DB, quyền)
OfficeRoomHub.SendChat / SendRoomChat (FE không còn gọi từ TEST-125; giữ cho client khác / script cũ) ──cùng đường ChatApi → ChatFanout──▶ ChatHub + HUD 3D
Realtime ──POST /api/chat/internal/rooms/{id}/members (X-Chat-Key)──▶ Api   (chỉ cấp thành viên kênh phòng)
```

Api là nguồn sự thật (lưu, quyền, giới hạn 1 tin / giây / tài khoản — `ChatThrottle`). Realtime không ghi DB, gọi Api bằng **cookie của kết nối**. Người nhận do Api trả (`recipients`: `null` = Office, còn lại = nhóm `u:{userId}` + người gửi). Nhiều kết nối / tài khoản (không đá kết nối cũ như hub văn phòng). `Chat__InternalKey` ([env.md](../architecture/env.md)) chỉ để Realtime báo "người này vừa vào phòng X" (Api không biết vị trí 3D); so sánh thời gian cố định, thiếu khoá → không khớp.

## Schema `chat`

| Bảng (migration `InitialChat`) | Nội dung |
| --- | --- |
| `conversations` | `Type` (Office / Room / Direct / Group), `RoomId`, nhóm: `Title`, `CreatedBy`, `OwnerId`, `AvatarFileKey`, `AvatarUpdatedAt` (`ChatGroupOwnerAvatar`), mốc xoá `ClearedSeq` / `ClearedAt` / `ClearedBy` (`ChatClearHistory`), `UserLowId` < `UserHighId`, `LastSeq`, `LastMessageAt`, `LastPreview` (bản sao để liệt kê). Unique: một Office, một dòng / `RoomId`, một dòng / cặp |
| `room_members` | `(ConversationId, UserId)`, `JoinedAt` — người từng ở trong phòng / thành viên nhóm |
| `messages` | `Id` (v7), `Seq` (identity, con trỏ cuộn), `ConversationId`, `SenderId`, `SenderName` (snapshot), `Text` ≤ 1000, `CreatedAt`, `DeletedAt` (xoá mềm), `ClientId` (unique cùng hội thoại + người gửi), `ByBot` (token bot — migration `ChatByBot`), `MentionedUserIds uuid[]` (@nhắc — `ChatMentions`, [chat-extras.md](chat-extras.md#nhắc-trong-tin-test-70)) |
| `attachments` | `MessageId`, `FileKey`, `FileName`, `ContentType`, `Size`, `IsImage` |
| `read_states` | `(ConversationId, UserId)`, `LastReadSeq` |
| `upload_tickets` | vé tải lên chưa gắn tin (dọn cả file S3 sau 24 giờ khi có vé mới) |

## Hội thoại

| Loại | Ai thấy / gửi | Ghi chú |
| --- | --- | --- |
| `Office` | mọi tài khoản | tên "Toàn văn phòng"; bí danh `office` |
| `Room` | **thành viên** (từng đứng trong phòng ở 3D) | mỗi phòng có tường trong `shared/office-map.json` một kênh (tạo lúc khởi động, `ChatMigrator`); bí danh `room:<id>`; thành viên gửi được cả từ web |
| `Direct` | đúng hai người | người ngoài (kể cả admin / HR) nhận **404** |
| `Group` | thành viên (ai cũng tạo được) | [chat-extras.md](chat-extras.md#nhóm-tuỳ-chọn-conversationtypegroup) |

Thành viên phòng: Realtime báo khi người chơi **bước vào** phòng có tường (`OfficeRoomHub.Move`, không chặn, lỗi chỉ log) và trước khi gửi tin phòng; xem được lịch sử cũ nhưng không bị tính chưa đọc. Khu mở không tường không có kênh.

## Chi tiết

API `/api/chat` + tệp đính kèm (vé, chuyển tiếp TEST-156): [chat-api.md](chat-api.md). Ngăn cài đặt (nút ⚙) + kho Ảnh / Tệp / Link (TEST-285): [chat-settings.md](chat-settings.md).

## Realtime (`/rt/hub/chat`, MessagePack)

`Send(conversationId, text?, uploadIds?, clientId?)` → `ChatMessageDto` và `Delete(messageId)`; server → client `Message`, `MessageDeleted(conversationId, messageId)`, `Kicked`; nhóm: `UpdateGroup` / `LeaveGroup` → `ConversationUpdated` ([chat-settings.md](chat-settings.md)); `ClearConversation` → `ConversationCleared` ([chat-clear-history.md](chat-clear-history.md)). Lỗi Api → `HubException(detail)`. Tin tới cả kết nối của người gửi → client khử trùng theo `id` / `clientId`. Kết nối bị `Abort` nếu phải đổi mật khẩu / chưa bật 2FA; `ChatSessionWatch` kiểm tra cookie mỗi `Realtime__SessionCheckSeconds`. Vào HUD 3D (`ChatFanout`): Office → nhóm `office`; Room → người đang đứng trong phòng; Direct + tin thu hồi không vào 3D; tin chỉ có tệp hiện `[Ảnh] tên` / `[Tệp] tên`. HUD vẫn cắt 200 ký tự.

## Front-end (`features/chat/`)

`ChatProvider` (bọc `MainLayout` và trang `/office` qua `features/office/components/office-page` — TEST-125; đã có provider ở trên → chỉ trả children, không mở kết nối thứ hai) giữ một kết nối, tự nối lại và bù tin lỡ; gửi lạc quan bằng `clientId`; hub chưa nối thì gửi qua REST; `send` nhận Guid hoặc bí danh `office` / `room:<id>` (bản lạc quan ở cache bí danh được gỡ khi server trả tin) và trả `Promise<boolean>`; kênh phòng lỗi → chờ 1,5 giây thử lại **một lần** (thành viên phòng do `Move` cấp nền, gửi ngay sau khi bước vào có thể chưa kịp). Trang `/chat`: danh sách + khung chat, "Tin nhắn mới", kéo-thả / dán ảnh, xem ảnh toàn màn hình bằng `ImageViewer` dùng chung (TEST-147: chuyển qua mọi ảnh của các tin đã tải, zoom, tải về — [frontend-media.md](../architecture/frontend-media.md)), "Thu hồi", mobile hai màn hình; **tự cuộn** (`MessagePane`, dùng chung /chat + khung 3D): đang ở cuối (cách đáy < 120 px) → tin mới / nội dung cao lên sau khi vẽ (ảnh tải xong, cảm xúc, tin sửa — `ResizeObserver` trên thẻ con của khung cuộn, TEST-148) vẫn bám đáy; đã cuộn lên đọc tin cũ thì không kéo xuống; tải tin cũ giữ nguyên chỗ đang đọc; hội thoại đang mở nằm trên URL `?c=<id>` (reload / gửi link giữ nguyên), bản nháp chưa gửi giữ theo hội thoại trong `sessionStorage` (`chat-draft:<id>`); nút có badge ở `Header` + mục "Tin nhắn" ở sidebar. **Badge = tổng các dòng** (TEST-110): tải danh sách xong → số tổng = tổng `unread`; `markRead` / quay lại tab tải lại số tổng (+ danh sách khi tab hiện); hub / đã đọc trong lúc tải (`bumpUnreadEpoch`) → tải lại. **Âm báo** dùng lại `playNotificationSound` ([notifications.md](notifications.md)): tin người khác khi hội thoại không đang mở / hiển thị → phát; mở app mà còn chưa đọc → phát **một lần** mỗi phiên trình duyệt.

## Test

`dotnet test` (`OfficeHub.Modules.Chat.Tests`, `OfficeHub.Realtime.Tests/Chat*`); e2e trên DB tạm `chat-e2e.ts` + `chat-ui-e2e.ts` (Vite **:5173**) — [e2e.md](../architecture/e2e.md).

## Chưa làm

Giới hạn dung lượng tổng (việc ở bảng dự án TEST). Đã làm 2026-11-12: [chat-extras.md](chat-extras.md); dọn file của vé tải lên bỏ dở: [news-extras.md](news-extras.md#dọn-tệp-mồ-côi-cả-chat).
