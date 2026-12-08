# Bảng tin — API, front-end và MCP

> Phần của [news.md](news.md) — API `/api/news`, giao diện `features/news/`, công cụ MCP.

## API (`/api/news`, đăng nhập)

| Method | Path | Kết quả |
| --- | --- | --- |
| GET | `/feed?cursor=&take=&authorId=&mine=` | `{ pinned (chỉ trang đầu), items, nextCursor }` — con trỏ `Seq` giảm dần, take 1–30 |
| GET | `/posts/{id}` · POST `/posts` · PUT `/posts/{id}` · DELETE `/posts/{id}` | chi tiết · đăng · sửa (không đổi được `SendEmail`; `removeMediaIds` gỡ tệp) · xoá mềm (tác giả hoặc HR) |
| PUT / DELETE | `/posts/{id}/reaction` · `/comments/{id}/reaction` | thả / gỡ cảm xúc → `{ total, counts, mine }` |
| GET | `/posts/{id}/reactions` · `/comments/{id}/reactions` | ≤ 100 người đã thả (tên + loại) |
| GET | `/posts/{id}/comments?after=&take=` | bình luận gốc (tăng dần `Seq`) + mọi trả lời của chúng, `hasMore` |
| POST | `/posts/{id}/comments` · PUT / DELETE `/comments/{id}` | bình luận (`text`, `parentId`, `uploadId`) · sửa (chính chủ) · xoá (chính chủ / chủ bài / HR) |
| POST | `/uploads` · GET `/media/{id}/url?download=` | vé + presigned PUT · link mới |
| GET | `/people?search=` · `/departments` | ≤ 20 người (tìm + xếp hạng chung — [news-extras.md](news-extras.md) TEST-71) · phòng ban (kèm `parentId`) |
| GET | `/unseen-count` · POST `/seen` | số bài mới của người khác · đánh dấu đã xem (lần đầu tự coi như đã xem hết) |
| POST | `/admin/posts/{id}/hide\|unhide\|pin\|unpin`, `/admin/comments/{id}/hide\|unhide` | **`AuthPolicies.Hr`**; ẩn **bắt buộc lý do**; ghim 1–90 ngày (mặc định 7) chỉ cho bài `Company` đang hiện |

## Front-end (`features/news/`)

- **`/news`** (menu Chung → "Bảng tin", badge bài mới): cột giữa `max-w-2xl`, ô "Bạn muốn chia sẻ điều gì?", tab Tất cả / Bài của tôi, bài ghim trên đầu, cuộn vô hạn (IntersectionObserver). Vào trang = `POST /seen`.
- **`/news/{id}`** (`?comment=<id>` cuộn tới bình luận) cho email / chuông (target `news_post` → `notificationRoute`, `features/notifications/utils/target.ts`).
- Hộp soạn bài: **Tiptap** (`@tiptap/react` + `starter-kit` + `extension-placeholder`), **lazy load** → chunk `post-editor` riêng (~400 KB không vào gói chính); thanh công cụ đậm / nghiêng / gạch chân / H2 / danh sách / trích dẫn / link / emoji / @nhắc + `AudiencePicker` + đính kèm (tiến độ tải S3) + ☑ email + ☑ tắt bình luận.
  Bố cục (TEST-73): điện thoại (< sm) toàn màn hình `h-dvh`, header dính có ✕ + tiêu đề + nút Đăng (chỉ render **một** nút `submit-post`, đổi chỗ theo `matchMedia`), thanh công cụ cuộn ngang, khối "Tuỳ chọn" thu gọn được, chừa `safe-area-inset`; tablet một cột `max-w-2xl`; ≥ lg 2 cột (trái editor cao `clamp(16rem,50vh,40rem)` + lưới thumbnail 3–4 cột, phải 20rem người xem / đính kèm / tuỳ chọn), rộng tối đa `min(64rem, 90vw)`; header + footer cố định, chỉ thân hộp cuộn. Lưới lồng nhau dùng `grid-cols-1` (cột `auto` để thanh công cụ nowrap làm tràn ngang).
- `PostCard`: thu gọn bài dài, lưới ảnh / video kiểu FB + xem ảnh lớn bằng `ImageViewer` dùng chung (TEST-147 — [frontend-media.md](../architecture/frontend-media.md)), hover ra 6 emoji, bình luận một cấp; menu sửa / xoá / ghim / ẩn theo cờ `canEdit` / `canDelete` / `canHide` **do BE trả** (không suy từ vai trò).
- `RecentNews`: thẻ "Bảng tin" ở `/` (gọn, 2 dòng) và tab **Tin tức** của 📌 Bảng tin trong 3D (`full`: nội dung đầy đủ + ảnh/tệp, không rút gọn; bấm tên tác giả mở bài ở tab mới để giữ phiên 3D) — [office-documents.md](office-documents.md).

## MCP

- **Đọc** (ai cũng được): `list_news_feed`, `get_news_post` ([mcp.md](mcp.md)). Token AI được `GET /api/news/feed` và `GET /api/news/posts/*` (`AccessTokenAuth`); endpoint tự trả `contentHtml = null` + media / ảnh bình luận **không có url** khi gọi bằng token AI (`ClaimsPrincipal.IsAccessToken()`).
- **Đăng bài — admin / HR hoặc chức vụ có cờ `PostNewsViaAi`** (thêm 2026-11-09; cờ chức vụ "Đăng bảng tin qua AI" 2026-11-27 TEST-265, vd nhân sự quản lý mạng xã hội — [organization.md](organization.md)): `create_news_post`. Token được `POST /api/news/posts` (khớp đúng path), nhưng `CreateAsync` trả **403** nếu gọi bằng token mà `NewsRules.CanPostViaAi(IsHr(), cờ chức vụ)` sai (nhân viên vẫn đăng trên web; hồ sơ đã nghỉ / chưa gắn → không có cờ). Chức vụ có cờ **vẫn chịu hạn mức 3 bài email / ngày** (chủ dự án chốt), ẩn / ghim vẫn chỉ HR, và **400** nếu có `uploadIds` (AI không tải tệp được). Tool đổi Markdown đơn giản → HTML (`NewsTools.MarkdownToHtml`, test `NewsMarkdownTests`), Api vẫn lọc bằng `HtmlCleaner`; phạm vi `Company` / `Departments` (phòng ban nhận id / tên / mã); email + hạn mức như trên web (admin / HR không giới hạn).
- Sửa / xoá bài, bình luận, cảm xúc, tải tệp, ẩn / ghim **chỉ trên web**.
