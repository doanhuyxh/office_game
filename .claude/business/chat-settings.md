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
  và nút **Rời nhóm** ở khối thao tác cuối ngăn. Ảnh / tên nhóm sửa được → việc avatar nhóm; "Xoá lịch sử trò chuyện" ở khối thao tác: [chat-clear-history.md](chat-clear-history.md).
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

## Nhóm: ảnh, tên, chủ nhóm (TEST-286)

Chủ dự án chốt 2026-12-10: **mọi thành viên** đổi được ảnh + tên nhóm; nhóm có **chủ nhóm** (`conversations.OwnerId`, `CreatedBy` chỉ còn là lịch sử);
**không** có nút "Chuyển quyền chủ nhóm" khi không rời. Code: `Infrastructure/ChatGroups.cs`, `Domain/ChatGroupRules.cs`,
`ImageThumbnail.ToSquareJpeg`; FE `group-profile/`, `group-avatar-dialog/`, `transfer-owner-dialog/`.

- `PATCH /api/chat/conversations/{id}` `{title?, avatarUploadId?, removeAvatar?}`: chỉ `Group` (khác → 400), người ngoài → 404, token AI → 403.
  Tên trim 1–100 ký tự. Ảnh qua vé `POST /uploads` của chính mình cho nhóm này, chỉ JPEG / PNG / WebP ≤ 10 MB (sai → 400), server cắt giữa
  thành ô vuông **256 px JPEG**, lưu `chat/avatars/{conversationId}/{guid}.jpg`, xoá ảnh cũ + file gốc của vé; ảnh hỏng → **422**.
  Gửi cả `avatarUploadId` và `removeAvatar` → 400. Kết quả `{conversation, messages, recipients}`.
- Mỗi thay đổi thật ghi một **tin hệ thống** (`SenderId` rỗng, như kênh phòng): "X đã đổi ảnh nhóm" / "X đã gỡ ảnh nhóm" /
  "X đã đổi tên nhóm thành "…""; tên không đổi → không ghi. Người thao tác được đánh dấu đã đọc tới tin đó.
- `ConversationDto` thêm `avatarUrl` (presigned 60 phút, null = biểu tượng cũ) + `ownerId`; `GET /members` thêm `isOwner` (FE nhãn **Chủ nhóm**).
- `DELETE /conversations/{id}/members/me?newOwnerId=`: không phải chủ → rời như cũ. Chủ rời, nhóm còn người → chủ mới = `newOwnerId`
  (không phải thành viên còn lại → 400) hoặc, không gửi, thành viên `JoinedAt` sớm nhất (cùng lúc → `UserId` nhỏ hơn) — client cũ không bị chặn;
  tin hệ thống "X đã rời nhóm · Y là chủ nhóm mới". Chủ là người cuối → `OwnerId = null`. Đổi chủ + xoá thành viên trong **một transaction**,
  khoá dòng hội thoại `FOR UPDATE` (hai người rời đồng thời không làm nhóm mất chủ). Đã rời → 404.
- Migration `ChatGroupOwnerAvatar`: thêm `OwnerId`, `AvatarFileKey`, `AvatarUpdatedAt`; điền `OwnerId` nhóm cũ = `CreatedBy` nếu còn là thành viên,
  không thì người vào sớm nhất, nhóm rỗng → null (cùng quy tắc `ChatGroupRules.InitialOwner`).
- Realtime: hub `UpdateGroup(conversationId, title?, avatarUploadId?, removeAvatar?)` và `LeaveGroup(conversationId, newOwnerId?)` gọi Api bằng cookie
  kết nối, phát tin hệ thống (`Message`) + `ConversationUpdated({id, type, title, avatarUrl, ownerId})` tới thành viên hiện tại (đổi nhóm: cả các tab
  khác của người thao tác; rời: không gửi người rời). Hub chưa nối → REST rồi FE tự áp kết quả.
- FE: ngăn nhóm — bấm ảnh mở hộp "Ảnh nhóm" (chọn → xem trước tròn → Lưu; Gỡ ảnh khi đang có), bút chì sửa tên tại chỗ; `ConversationIcon`
  hiện ảnh nhóm ở danh sách, đầu khung, cột thu gọn 3D. Chủ bấm "Rời nhóm" khi còn người → hộp chọn người nhận (chọn sẵn người vào sớm nhất);
  chỉ còn mình → hỏi xác nhận như cũ.
- Test: `ChatGroupsTests.cs`, `ImageThumbnailTests` (ô vuông), `ChatRoutingTests` (`ToHubConversation` / `GroupMessages`); e2e phần "TEST-286"
  của `scripts/dev/chat-settings-e2e.ts` (REST + 2 trình duyệt, rời đồng thời trên Postgres thật).
