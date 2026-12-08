# Bảng tin (module News)

> Nguồn sự thật là code: `backend/src/Modules/News/`, `frontend/src/features/news/`; nếu code khác tài liệu, tin code và sửa tài liệu. Về [README.md](README.md).

Chủ dự án chốt 2026-11-07 (đừng hỏi lại): bảng tin **kiểu Facebook** — **ai cũng đăng được**, người đăng chọn phạm vi người xem; **có bình luận**; **gửi email là tuỳ chọn khi tạo bài**; **không có chuyên mục**; **mở cho AI đọc**; soạn bài bằng **trình soạn thảo rich-text**; có **video** và tệp, lưu S3 thư mục `feed/`; **@nhắc tên làm luôn**.

## Phạm vi người xem (`Audience`)

| Giá trị | Ai xem được |
| --- | --- |
| `Company` | Mọi tài khoản |
| `Departments` | Người thuộc phòng đích **hoặc phòng con** của nó (`NewsRules.DepartmentChain` đi ngược lên cha; bài cho phòng con thì phòng cha **không** thấy) |
| `Custom` | Đúng những tài khoản được chọn |
| `Private` | Chỉ tác giả |

- Tác giả **luôn** thấy bài mình. Phạm vi tính **lúc đọc** (chuyển phòng ban → thấy bài phòng mới, mất bài phòng cũ).
- Mọi đường đọc (feed, chi tiết, bình luận, cảm xúc, link tệp, MCP) lọc qua `NewsStore.Visible` / `FindVisibleAsync` → ngoài phạm vi là **404** (không lộ có bài). Admin / HR **không** có đường đọc bài `Private` / `Custom` của người khác (giống tin 1-1 ở [chat.md](chat.md)).
- Bài **bị ẩn** (kiểm duyệt): chỉ tác giả + HR thấy; tác giả không sửa được (409), người khác bình luận → 404.

## Schema `news` (migration `InitialNews`)

| Bảng | Nội dung |
| --- | --- |
| `posts` | `Seq` (identity = con trỏ feed), `AuthorUserId` + `AuthorName` (snapshot), `ContentHtml` (đã lọc) + `PlainText`, `Audience`, `CommentsDisabled`, `SendEmail`, `PinnedUntil`, `HiddenAt` + `HiddenReason` + `HiddenByUserId`, `EditedAt`, `DeletedAt`, `ReactionCount` / `CommentCount` (bản sao để feed không phải đếm) |
| `post_targets` | `(PostId, Kind, TargetId)` — `Department` = id phòng ban, `User` = id tài khoản |
| `post_media` | `Kind` (Image / Video / File), `FileKey`, `FileName`, `ContentType`, `Size`, `Order` |
| `comments` | `Seq`, `PostId`, `ParentId` (**một cấp**: trả lời của trả lời gom về gốc), `Text` ≤ 2000, `ImageKey/Name/ContentType`, `EditedAt`, `HiddenAt` + lý do, `DeletedAt`, `ReactionCount` |
| `reactions` | `(TargetType, TargetId, UserId)` → `Type` (Like / Love / Haha / Wow / Sad / Angry) — mỗi người **một** cảm xúc / mục |
| `post_views` · `PublishAt`, `SharedPostId` trên `posts` | ai đã xem · hẹn giờ · chia sẻ lại — [news-extras.md](news-extras.md) |
| `mentions`, `feed_states`, `upload_tickets` | người được @nhắc (không mở rộng quyền xem) · `LastSeenSeq` cho badge · vé tải lên chưa gắn bài (dọn sau 24 giờ) |

Xoá bài / bình luận là **xoá mềm**; bình luận gốc đã xoá mà còn trả lời thì giữ chỗ "đã bị xoá".

## Nội dung & an toàn

- FE gửi HTML, BE **lọc bằng `HtmlCleaner`** (NuGet `HtmlSanitizer`) trước khi lưu: chỉ `p br strong b em i u s h2 h3 ul ol li blockquote a span code pre hr`, thuộc tính `href target rel data-mention`, scheme `http(s) mailto tel`; link luôn `target=_blank` + `rel=noopener noreferrer nofollow`; `data-mention` chỉ nhận Guid. Không ảnh / style / script trong thân bài. Test XSS: `OfficeHub.Modules.News.Tests`.
- `PlainText` (`NewsRules.ToPlainText`) dùng cho email, MCP, xem trước. Giới hạn **20.000** ký tự chữ thuần.
- **@nhắc**: trong bài là `<span data-mention="<userId>">`, trong bình luận là `@[Tên](<userId>)` (`NewsRules.ExtractMentions`). Chỉ báo cho người **xem được bài** (`FilterVisibleAsync`).

## Tệp (S3 `feed/`)

`POST /uploads` → vé + presigned PUT 60 phút → trình duyệt PUT thẳng S3 (cần CORS — [env.md](../architecture/env-services.md#s3-cors-kho-tài-liệu)) → đăng bài kèm `uploadIds`, Api `HEAD` kiểm tra đã lên + dung lượng. Khoá `feed/{yyyy}/{MM}/{vé}/{tên-an-toàn}` (dưới `files/`), **không** chung `documents/` / `chat/`. Ảnh (jpeg/png/webp/gif) ≤ **10 MB**, video (mp4/webm/quicktime) ≤ **200 MB**, tệp khác ≤ **25 MB**; tối đa **10 tệp/bài**; chặn đuôi chạy chương trình + `.html` / `.svg`. Bình luận: **1 ảnh**. Link trả về là presigned GET 60 phút (`GET /media/{id}/url` lấy link mới).

## Email + thông báo

| Khi | Ai nhận | Kênh | `Category` |
| --- | --- | --- | --- |
| Đăng bài có ☑ "Gửi email" | mọi người trong phạm vi (trừ tác giả) | email + app | `news_published` |
| Bình luận / trả lời | chủ bài · người được trả lời | chỉ app | `news_comment` |
| Được @nhắc (bài / bình luận) | người được nhắc, nếu xem được bài | chỉ app | `news_mention` |
| HR ẩn / gỡ bài hoặc bình luận | tác giả (kèm lý do) | chỉ app | `news_moderated` |

- Email **chỉ gửi một lần lúc đăng**, sửa bài sau đó không gửi lại; `Private` + email → 400. Bài **không** chọn email thì không tạo chuông (chỉ badge "bài mới").
- **Hạn mức chống spam**: mỗi người **3 bài có email / ngày** (theo ngày giờ VN, `NewsRules.StartOfDay`) → quá thì **429**; admin / HR không giới hạn. Giới hạn tốc độ: 1 bài / 5 giây, 1 bình luận / giây (`NewsThrottle`).
- Cảm xúc **không** tạo thông báo (tránh ồn).

## Chi tiết

API `/api/news`, front-end `features/news/`, MCP: [news-api.md](news-api.md).

## Test

`dotnet test` (`OfficeHub.Modules.News.Tests`: phạm vi, chuỗi phòng ban, lọc XSS, @nhắc, giới hạn tệp, mốc ngày VN); e2e trên DB tạm `news-e2e.ts` — [e2e.md](../architecture/e2e.md).

## Chưa làm

Tìm kiếm toàn văn (TEST-61), sửa / xoá cảm xúc hàng loạt, video xem trước dạng stream / chuyển mã (hiện phát trực tiếp từ presigned URL, trình duyệt tự tải theo đoạn). Đã làm 2026-11-12 (hẹn giờ, ai đã xem, chia sẻ lại, bài mới tự hiện, dọn tệp mồ côi): [news-extras.md](news-extras.md).
