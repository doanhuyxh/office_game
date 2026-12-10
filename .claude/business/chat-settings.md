# Tin nhắn: ngăn cài đặt hội thoại + kho Ảnh / Tệp / Link (TEST-285)

> Phần của [chat.md](chat.md). Code: `Features/ConversationSettingsEndpoints.cs`, `Infrastructure/ChatLibrary.cs`, `ChatRules.ExtractLinks` (module Chat);
> FE `features/chat/components/conversation-settings/`, `conversation-library/`, `group-members/`, `hooks/useConversationLibrary.ts`.

Chủ dự án chốt 2026-12-10 (đừng hỏi lại): ngăn cài đặt mở bằng nút ⚙ ngay cạnh nút kính lúp ở đầu `MessagePane`, có ở **mọi loại** hội thoại;
kho kiểu Messenger gồm 3 tab Ảnh · Tệp · Link; **không** lấy tiêu đề / ảnh xem trước của link (gọi ra ngoài, rủi ro SSRF); **không** nhảy tới tin cũ
trong đoạn chat từ kho (ngoài phạm vi). Đây là việc nền cho avatar nhóm và xoá lịch sử trò chuyện.

## Giao diện

- Ngăn bên phải khi khung chat ≥ **600 px** (container query `@container/pane` trên gốc `MessagePane`, cột `w-80`, nút ✕);
  hẹp hơn (mobile, khung chat văn phòng 3D) → ngăn phủ cả khung, nút ← quay lại. Khung 3D tự có vì dùng chung `MessagePane`.
- Đầu ngăn: biểu tượng, tên hội thoại, dòng phụ theo loại — **1-1**: phòng ban · chức danh · mã người kia (`useChatPeer`); **Nhóm**: "Nhóm chat";
  **Kênh phòng** / **Toàn văn phòng**: mô tả kênh.
- **Nhóm**: mục Thành viên (danh sách, người tạo nhóm, "Thêm người" — trước là hộp thoại `GroupMembersDialog`, đã bỏ cùng nút 👥 ở đầu khung)
  và nút **Rời nhóm** ở khối thao tác cuối ngăn. Ảnh / tên nhóm sửa được → việc avatar nhóm; mục "Xoá lịch sử trò chuyện" → việc xoá lịch sử (đặt vào khối thao tác).
- Kho: tab chưa mở thì chưa tải. **Ảnh** = lưới 3 cột, bấm mở `ImageViewer` dùng chung (chuyển qua các ảnh đã tải của kho, tải về);
  **Tệp** = tên, cỡ, người gửi, ngày, nút tải (`downloadAttachment` — xin link mới); **Link** = host, URL (tab mới, `rel="noopener noreferrer"`),
  người gửi, ngày. Cuộn tới cuối → tải trang cũ hơn (IntersectionObserver).
- Làm mới: mở lại ngăn / tab luôn tải lại (`staleTime: 0`); đang mở mà cache tin của hội thoại đổi (tin mới qua hub, thu hồi) → tải lại kho
  (`useLibraryAutoRefresh`: dấu hiệu = Seq tin mới nhất + số tin đã thu hồi).

## API

`GET /api/chat/conversations/{id}/library?kind=media|files|links&before=&take=` (đăng nhập; `id` = Guid / `office` / `room:<id>`):

| Tham số / trường | Ý nghĩa |
| --- | --- |
| `kind` | `media` = đính kèm `IsImage`; `files` = đính kèm còn lại; `links` = URL trong chữ tin. Sai / thiếu → 400 `kind` |
| `take` | số **tin** mỗi trang, mặc định 30, kẹp 1–50 |
| `before` | `seq` tin — lấy tin cũ hơn; truyền `nextBefore` của trang trước |
| `items[]` | `{messageId, seq, senderId, senderName, createdAt, attachment?, url?, host?}` — media / files có `attachment` (`AttachmentDto`, link presigned 60 phút), links có `url` + `host` |
| `hasMore` · `nextBefore` | còn trang cũ hơn · con trỏ trang sau (null khi hết) |

- Quyền như đọc tin (`ChatStore.CanAccessAsync`): người ngoài nhóm / kênh phòng, người thứ ba của 1-1 → **404**; Toàn văn phòng ai cũng xem.
- Bỏ tin đã thu hồi; mới nhất trước. Phân trang theo **tin**, không theo mục: một tin nhiều ảnh / link luôn nằm trọn trong một trang
  (một trang có thể > `take` mục).
- Link: lọc thô ở DB (`lower(text)` chứa `http://` / `https://`), server tách bằng regex `ChatRules.ExtractLinks` — theo thứ tự, bỏ trùng trong tin,
  bỏ dấu câu dính cuối và ngoặc đóng thừa, chỉ URL http(s) tuyệt đối có host. **Không thêm cột** DB.
- Route **không** nằm trong allowlist token AI (`AccessTokenAuth`) → token bị từ chối; endpoint cũng trả 403 cho token (phòng hờ).

## Test

`OfficeHub.Modules.Chat.Tests/ChatLibraryTests.cs` (EF InMemory: 3 kind, `before`, take ≤ 50, bỏ tin thu hồi, nhiều link / tin, người ngoài,
người thứ ba 1-1, tách link). e2e DB + S3 tạm: `scripts/dev/chat-settings-e2e.ts` (REST + giao diện `/chat`, mobile 390 px, khung 3D).
