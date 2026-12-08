# Đăng bài MXH: chống đăng trùng, huỷ đúng, báo lỗi đúng, dọn tệp (TEST-209)

> Nguồn sự thật là code: `Domain/SocialRules.cs` (`ClassifyPublishError`, `StaleMedia`, `MediaTooOld`, `CancelPublishingNote`), `Infrastructure/SocialService.cs`
> (`PublishTargetAsync`, `FailStuckAsync`, `CancelPendingAsync`, `PurgeStaleMediaAsync`, `SocialMediaCleanupJob`), `Features/SocialPostEndpoints.cs` (`CancelAsync`).
> Về [assets-social.md](assets-social.md). Chủ dự án chốt 2026-12-01.

## Thử lại khi Facebook báo lỗi (`SocialRules.ClassifyPublishError`)

| Lỗi Graph | Xử lý |
| --- | --- |
| HTTP 429, mã 4 / 17 / 32 / 341 / 613 (giới hạn tần suất), không kết nối được | chắc Facebook **chưa** nhận → thử lại sau 1 rồi 5 phút, tối đa 3 lần |
| HTTP 5xx, mã 1 / 2 (lỗi không xác định) | có thể Facebook **đã** nhận → Lỗi "Không rõ kết quả, kiểm tra Trang trước khi đăng lại (…)", **không** tự đăng lại |
| Hết giờ chờ (timeout HttpClient) | như trên, "(Facebook phản hồi quá lâu)" |
| Còn lại: 368 (bị chặn vì chính sách), 10 / 200 thiếu quyền, 190 / 102 token… | Lỗi ngay với lý do của Facebook (190 / 102 còn đánh dấu BM "Token lỗi") |

`SocialRules.IsTransient` (danh sách cũ, gồm cả 1 / 2 / 368 / 5xx) **chỉ** dùng cho kiểm tra token (`MarksTokenInvalid`, [assets-social-token-check.md](assets-social-token-check.md)) — hành vi đó không đổi.

## Timeout

- Lệnh Graph thường: 120 giây (`SocialRules.GraphTimeout`, HttpClient `facebook-graph`).
- Đăng video (`{page}/videos` + `file_url`): Facebook tự tải tệp từ S3 rồi mới trả kết quả → HttpClient riêng `facebook-graph-video`, **10 phút** (`VideoPublishTimeout`). Link S3 cho Facebook còn hạn 2 giờ (`FetchUrlTtl`) > timeout (có test).
- Chỉ khi test: `Facebook__HttpTimeout` / `Facebook__VideoTimeout` (TimeSpan) thay hai mức trên.
- Chưa đo với Facebook thật (video lớn mất bao lâu) — việc ở cột Lưu trữ của dự án `TEST`.

## Lỗi ngoài dự kiến + đích kẹt

- Lỗi không phải Graph / mạng trong lúc đăng (giải mã page token, tạo link S3, DB…) → bắt ở `PublishTargetAsync`: ghi log chi tiết, đích chuyển **Lỗi ngay** với câu chung "Lỗi hệ thống khi đăng, liên hệ quản trị viên — kiểm tra Trang trước khi đăng lại" (UPDATE có điều kiện "Đang đăng") + chuông `social_post` cho người đăng. Ghi lỗi cũng thất bại (DB mất) → để đích kẹt, xử lý ở dưới.
- Đích kẹt "Đang đăng" > 15 phút (Api dừng giữa chừng) → `FailStuckAsync` (mỗi lượt job đăng): Lỗi "Không rõ kết quả … (máy chủ dừng khi đang đăng)" + chuông người đăng. Mỗi đích một UPDATE có điều kiện → không báo hai lần.
- Chuông dùng lại loại `social_post` có sẵn ("Đăng bài lên "…" thất bại") — không thêm loại thông báo mới.

## Huỷ khi job đang đăng

- Huỷ bài (`POST /posts/{id}/cancel`) và thu hồi / ngừng dùng BM (`CancelPendingAsync`) huỷ bằng **một câu UPDATE có điều kiện `Status = Pending`** — cùng điều kiện job dùng khi nhận đích. Đích job vừa nhận (Đang đăng) không bị ghi đè thành "Đã huỷ" (trước đây người dùng thấy "đã huỷ" nhưng bài vẫn lên trang).
- `CancelPendingAsync` chạy ngay, không chờ `SaveChanges` của người gọi (lỗi sau đó thì bài đã huỷ vẫn huỷ — phía an toàn).
- Phản hồi huỷ bài: `SocialCancelResultDto { post, cancelled, publishing }` — số trang huỷ được + số trang đang đăng (không huỷ được). Không huỷ được trang nào → 409, có trang đang đăng thì câu "N trang đang đăng, không huỷ được". Giao diện: còn trang đang đăng → toast cảnh báo "Đã huỷ X trang · N trang đang đăng, không huỷ được".

## Dọn ảnh / video không dùng (`SocialMediaCleanupJob`, `assets.social-media-cleanup`)

- Mỗi ngày (lần đầu 5 phút sau khi Api khởi động; chỉ khi test: `Facebook__MediaCleanupInterval`). Giả định một instance Api.
- Dọn `social_media` chưa gắn bài: chưa xác nhận > 1 ngày (link bỏ dở) hoặc đã xác nhận > 3 ngày (`SocialRules.StaleMedia`). Dùng `UploadCleanup.PurgeAsync`: xoá tệp S3 (key chính + key tạm `uploads/`) **trước**, rồi mới xoá dòng; xoá S3 lỗi → giữ dòng cho lần sau. Mỗi lượt tối đa 50 × 20 tệp.
- Tệp đã gắn bài (kể cả bài đã xoá mềm) không bao giờ bị dọn.
- Chỉ gắn vào bài (tạo / sửa) tệp tải lên trong **2 ngày** gần nhất (`MediaAttachWindow`) → chừa 1 ngày trước khi job được xoá, không có bài trỏ tới tệp vừa bị xoá. Quá hạn → 400 `mediaIds` "Ảnh / video tải lên đã quá 2 ngày — bỏ ra rồi tải lên lại".
- `POST /media` không còn tự xoá link bỏ dở (trước đây chỉ xoá dòng, để tệp lại S3).
- Còn sót: sửa bài (TEST-208) bỏ tệp mà xoá S3 lỗi → tệp mồ côi không có dòng (job không thấy); nên đặt lifecycle S3 cho `files/uploads/`.

## Test

`SocialRulesTests` (phân loại lỗi, kiểm tra token giữ nguyên, timeout, `StaleMedia`, `MediaTooOld`, câu huỷ) · `scripts/dev/social-e2e.ts` mục `[209]` (Graph giả trả 500/2, 368, #32, trả chậm 8 giây; psql sửa trạng thái / thời gian trên DB tạm).
