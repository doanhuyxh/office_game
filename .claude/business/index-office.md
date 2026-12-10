# Nghiệp vụ — Văn phòng 3D & giao tiếp: bản đồ / engine / nhân vật, chat, bảng tin, phòng họp

> Một phần mục lục [README.md](README.md). Chỉ mở file của module cần cho task.

| Khi sửa | Đọc |
| --- | --- |
| Văn phòng 3D, SignalR hub, bản đồ `shared/office-map.json`, chat HUD, voice token, chấm công trong 3D | [office.md](office.md) |
| Hub SignalR `/rt/hub/office` (sự kiện, quy tắc server, kiểm tra phiên, họ tên hiển thị) | [office-hub.md](office-hub.md) |
| Voice văn phòng 3D: kênh theo vị trí, token LiveKit, `VoiceGuard` | [office-voice.md](office-voice.md) |
| Tin nhắn: kênh Office / phòng / 1-1, ảnh + tệp, thu hồi, chưa đọc, `ChatHub` · sửa tin, cảm xúc, tìm, nhóm tuỳ chọn · khung chat trong văn phòng 3D | [chat.md](chat.md) · [chat-extras.md](chat-extras.md) · [chat-office.md](chat-office.md) |
| API `/api/chat`, tệp đính kèm (vé tải lên, chuyển tiếp) | [chat-api.md](chat-api.md) |
| Ngăn cài đặt hội thoại (nút ⚙), kho Ảnh / Tệp / Link (`/library`), thành viên nhóm trong ngăn | [chat-settings.md](chat-settings.md) |
| Xoá lịch sử trò chuyện (xoá mềm theo mốc `ClearedSeq`, mọi thành viên), quyền theo loại hội thoại, hub `ClearConversation` | [chat-clear-history.md](chat-clear-history.md) |
| Bảng tin: bài viết kiểu Facebook (ai cũng đăng, chọn phạm vi người xem), bình luận, cảm xúc, @nhắc, email tuỳ chọn, kiểm duyệt HR · hẹn giờ, ai đã xem, chia sẻ lại | [news.md](news.md) · [news-extras.md](news-extras.md) |
| API `/api/news`, front-end bảng tin, MCP bảng tin | [news-api.md](news-api.md) |
| Engine 3D (Three.js): camera, đi / tìm đường, ngồi, minimap, đồ đạc, avatar | [office-engine.md](office-engine.md) |
| Engine 3D: voice client, xem bot, quy tắc khi sửa, lộ trình | [office-engine-quy-tac.md](office-engine-quy-tac.md) |
| Tuỳ chỉnh nhân vật 3D: model, danh mục, `identity.user_avatars`, editor, `LookChanged` | [office-avatar.md](office-avatar.md) |
| Đặt phòng họp, chặn trùng giờ, mời họp, bảng "Đang họp" trong 3D | [meetings.md](meetings.md) |
| Mặt bằng văn phòng 3D + lộ trình đồ hoạ | [design/README.md](../../design/README.md) |
