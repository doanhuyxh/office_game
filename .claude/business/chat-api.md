# Tin nhắn — API và tệp đính kèm

> Phần của [chat.md](chat.md) — API `/api/chat` và tệp đính kèm (vé tải lên, chuyển tiếp).

## API (`/api/chat`, đăng nhập; enum dạng chuỗi)

| Method | Path | Kết quả |
| --- | --- | --- |
| GET | `/conversations` | Office đầu, còn lại theo tin mới nhất: `id, type, title, roomId, peerUserId, lastMessageAt, lastPreview, unread`, nhóm: `avatarUrl` (presigned 60 phút), `ownerId` |
| GET | `/unread-count` · `/people?search=` | `{count}` · ≤ 20 người để nhắn 1-1 (tìm không dấu theo tên / mã) |
| POST | `/conversations/direct` `{userId}` | lấy hoặc tạo 1-1 (chính mình 400, tài khoản khoá 404) |
| GET | `/conversations/{id}/messages?before=&take=` | `{items (tăng dần seq), hasMore}` — con trỏ `seq` thay `page/pageSize` (tin mới chen vào làm lệch trang) |
| POST | `/conversations/{id}/messages` `{text?, uploadIds?, forwardAttachmentIds?, clientId?}` | `SendResultDto` (`message, conversationType, roomId, roomName, recipients`) |
| DELETE | `/messages/{id}` · POST `/conversations/{id}/read` | thu hồi (chỉ người gửi; lặp lại = 200) · đã đọc → 204 |
| POST | `/uploads` · GET `/attachments/{id}/url?download=` | vé + presigned PUT 30 phút · link tải mới (404 nếu tin thu hồi / không phải thành viên) |
| GET | `/attachments/{id}` · `/attachments/{id}/preview?max=` | TEST-151 (cho MCP `view_attachment`, token AI chỉ tài khoản bot): `AttachmentDto` + link 10 phút · ảnh → JPEG cạnh dài ≤ 1280 (`BuildingBlocks/Imaging/ImageThumbnail`, SkiaSharp; không lưu bản thu nhỏ), không phải ảnh 400, hỏng / > 40 MP 422. Quyền như `/url` |
| GET | `/conversations/{id}/library?kind=media\|files\|links&before=&take=` | TEST-285 kho Ảnh / Tệp / Link của ngăn cài đặt: `{items, hasMore, nextBefore}`, phân trang theo tin (≤ 50), bỏ tin thu hồi, người ngoài 404, không cho token AI — [chat-settings.md](chat-settings.md) |
| PATCH | `/conversations/{id}` `{title?, avatarUploadId?, removeAvatar?}` | TEST-286 đổi tên / ảnh nhóm (mọi thành viên): `{conversation, messages, recipients}`; không phải nhóm 400, người ngoài 404, ảnh sai loại 400 / hỏng 422, không cho token AI — [chat-settings.md](chat-settings.md#nhóm-ảnh-tên-chủ-nhóm-test-286) |
| DELETE | `/conversations/{id}/members/me?newOwnerId=` | rời nhóm → `{conversation, messages, recipients}`; chủ rời chuyển quyền, `newOwnerId` ngoài nhóm 400 |
| DELETE | `/conversations/{id}/messages` | TEST-287 xoá lịch sử (xoá mềm theo mốc, mọi thành viên): `{conversationId, conversationType, roomId, roomName, clearedSeq, message, recipients}`; sau mốc chưa có tin mới → 204; 1-1 hai người / nhóm chủ nhóm / phòng + Office HR, không quyền 403, không xem được 404, không cho token AI — [chat-clear-history.md](chat-clear-history.md) |
| POST | `/internal/rooms/{roomId}/members` | `AllowAnonymous` + `X-Chat-Key`, 204 idempotent, sai khoá 401 |

`id` hội thoại: Guid, `office` hoặc `room:<id>`. Quy tắc (`Domain/ChatRules.cs`): trim, ≤ **1000** ký tự, cần chữ hoặc ≥ 1 tệp, ≤ **5** tệp; < 1 giây → **429**; gửi lại cùng `clientId` → trả tin cũ. **Chưa đọc** = tin người khác, chưa thu hồi, `Seq` > `LastReadSeq` và > mốc xoá lịch sử; Office khởi tạo ở tin mới nhất khi xem lần đầu, Room khi vào phòng, Direct bắt đầu từ 0. **Thu hồi**: API ẩn chữ + tệp (`deleted: true`) nhưng dòng và file S3 vẫn giữ. Sửa tin (24 giờ), cảm xúc, tìm: [chat-extras.md](chat-extras.md).

## Tệp đính kèm

`POST /uploads` → trình duyệt `PUT` thẳng S3 với đúng `Content-Type` (cần CORS — [env.md](../architecture/env-services.md#s3-cors-kho-tài-liệu)) → gửi tin kèm `uploadIds`, Api `HEAD` kiểm tra file đã lên + dung lượng. Khoá `chat/{yyyy}/{MM}/{vé}/{tên-an-toàn}` (dưới `files/` của `IFileStorage`), **không** chung `documents/`. Ảnh (jpeg / png / webp / gif) ≤ **10 MB**, tệp khác ≤ **25 MB**, chặn đuôi chạy chương trình; SVG tải về, không xem trực tiếp. `AttachmentDto.url` = presigned GET 60 phút (ảnh `inline`). Token AI (TEST-152): chỉ bot, kênh bot dùng được, ≤ 30 tệp / giờ — [office-bots.md](office-bots-chat.md).

**Chuyển tiếp (TEST-156)** `forwardAttachmentIds`: id tệp chat tôi xem được (tin chưa thu hồi, hội thoại tôi là thành viên) hoặc tệp bình luận việc trong dự án tôi xem được (Projects tra qua `ICommentFileLookup` — contract, không JOIN chéo schema). Server **chép** (`IFileStorage.CopyAsync`) sang khoá `chat/…` mới — bản trong tin sống độc lập (xoá bình luận / việc xoá file gốc). Cộng `uploadIds` ≤ 5 tệp / tin; bot: tính vào hạn mức 30 tệp / giờ. Id không có / không xem được → 400 `forwardAttachmentIds`; file gốc mất trên S3 → 409. Dùng cho bot ở phiên chat / họp không có Bash.
