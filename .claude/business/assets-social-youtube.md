# Kênh YouTube ở Tài sản → MXH (TEST-297)

> Về [assets-social-platforms.md](assets-social-platforms.md) (nền tảng MXH) · [assets-social.md](assets-social.md) (Facebook BM, quy tắc bàn giao chung). Chốt với chủ dự án 2026-12-16: chỉ **đọc dữ liệu công khai** bằng API key (không OAuth, không đăng video); quản lý kênh ở Tài sản; TEST-300 (2026-12-17) thêm mục menu Mạng xã hội → YouTube chỉ xem — [assets-social-platforms.md](assets-social-platforms.md); giao diện theo mẫu đã duyệt (bình luận đầu tiên của TEST-297).

## Dữ liệu (schema `assets`, migration `AssetsYouTubeChannels`)

- Kênh = một dòng `social_accounts` với `Platform = YouTube` (enum `SocialPlatform.YouTube = 1`, lưu chuỗi), `ExternalId` = ID kênh `UC…` (bắt buộc, duy nhất trong nền tảng — index `ux_social_accounts_external`). Bàn giao dùng `social_account_assignments` như BM.
- `social_youtube_channels` (1-1, khoá `AccountId` FK cascade): `Title` ≤ 300, `Handle` ≤ 100, `Description` ≤ 5000, `ThumbnailUrl` ≤ 1000, `PublishedAt`, `SubscriberCount` (null = kênh ẩn), `ViewCount`, `VideoCount`, `UploadsPlaylistId`, `SyncedAt` (lần thành công), `SyncAttemptedAt` (lần thử — chặn bấm dồn), `SyncError` ≤ 1000.
- `social_youtube_videos`: `VideoId` ≤ 20 (duy nhất theo `(AccountId, VideoId)`), `Title`, `Description` (chữ thuần), `ThumbnailUrl`, `PublishedAt` (index cùng `AccountId`), `DurationSeconds`, `ViewCount` / `LikeCount` (null = ẩn) / `CommentCount` (null = tắt), `Tags` (`text[]`), `SyncedAt`.

## YouTube Data API v3 (`Infrastructure/YouTubeApi.cs`)

- `channels.list` (`id` / `forHandle` / `forUsername`, part `snippet,statistics,contentDetails`) → `playlistItems.list` playlist uploads (50 / trang) → `videos.list` (≤ 50 ID / lần). Không dùng `search.list` (tốn quota).
- Khoá (tuỳ chọn): **TEST-298** admin lưu ở Hệ thống → Cấu hình → YouTube (`settings.system_settings` nhóm `youtube`, bí mật `apiKey` mã hoá) — ưu tiên hơn `YouTube__ApiKey` ([env-internal.md](../architecture/env-internal.md)); "Dùng lại .env" xoá khoá trên web. `YouTubeApi` + job đọc `RuntimeConfig.YouTubeApiKey` mỗi lần gọi → lưu / xoá có hiệu lực ngay. Nút "Kiểm tra" (`IYouTubeKeyCheck` ở `Assets.Contracts`, Settings gọi) = một lần `channels.list?part=id`, báo khoá sai / chưa bật API / hết quota; đạt → dò quyền hạn của khoá ([assets-social-youtube-key-scope.md](assets-social-youtube-key-scope.md), TEST-299). Khoá chỉ đi qua header `X-Goog-Api-Key`, không nằm trong URL / log / DTO. `YouTube__ApiUrl`, `YouTube__SyncInterval`, `YouTube__ProbeUrl` chỉ đổi khi test.
- Người dùng nhập link kênh (`youtube.com/@x`, `/channel/UC…`, `/user/x`, có / không `https://`, `www.`, `m.`), `@handle` hoặc ID. Server **chỉ phân tích chuỗi** (`YouTubeRules.ParseChannelRef`), không tải URL người nhập; host khác `youtube.com` → 400; `/c/…` → 400 "dùng @handle hoặc ID".
- Lỗi → câu tiếng Việt theo `reason` (`YouTubeRules.DescribeError`: hết quota, khoá sai, chưa bật API, không thấy kênh, mạng, 5xx).

## Đồng bộ (`YouTubeService`, job `YouTubeSyncJob`)

- Chạy khi thêm kênh, khi đổi ID kênh, khi bấm **Đồng bộ** (HR + người giữ; 409 nếu chưa có khoá / kênh ngừng dùng / đang đồng bộ / thử < 1 phút trước) và job `assets.youtube-sync` mỗi 6 giờ (lần đầu 4 phút sau khởi động) cho kênh đang dùng. Chưa có khoá → job không làm gì.
- Lấy **500 video mới nhất**. Chỉ khi lấy đủ thành công mới ghi DB và xoá video không còn trong kết quả (bị xoá / riêng tư / ra ngoài 500). Lỗi → chỉ ghi `SyncError` + `SyncAttemptedAt`, giữ số liệu + `SyncedAt` cũ. Lỗi một kênh không chặn kênh khác (mỗi kênh một scope).
- Đổi sang kênh khác (PUT) → xoá dòng `social_youtube_channels` + video cũ rồi đồng bộ lại. Nhập lại đúng ID / handle đang lưu (không phân biệt hoa thường) → không gọi YouTube, không xoá.
- Thiếu khoá (cả trên web lẫn `.env`): vẫn thêm kênh bằng ID `UC…` (handle / link → 400 "chỉ nhận ID") và bàn giao được; màn hình báo "Chưa cấu hình khoá YouTube". Có khoá mà YouTube lỗi khi nhập ID → vẫn lưu, `SyncError` ghi lỗi; nhập handle mà lỗi → 400 kèm lý do.

## API `/api/assets/social/youtube/channels` (không mở cho token AI)

| Endpoint | Quyền |
| --- | --- |
| `GET` (→ `{apiKeyConfigured, items}`) | HR: mọi kênh; người khác: kênh mình đang giữ (TEST-300) |
| `POST` · `PUT /{id}` | HR |
| `POST /{id}/assign` · `/return` · `/status` | HR — quy tắc như BM (`SocialRules.CannotAssign` / `CannotDisable`: phải thu hồi trước khi ngừng dùng) |
| `GET /{id}` · `POST /{id}/sync` | HR + người đang giữ |
| `GET /{id}/videos?page&pageSize&search&sort=newest\|views` (`PagedResult`, tìm `ILIKE` tiêu đề) · `GET /{id}/videos/{videoId}` · `GET /{id}/stats?days=` (TEST-301) | HR + người đang giữ |

Người khác → 404 (không lộ kênh có tồn tại). Chi tiết cho người giữ không có `note` / `history` (`canManage = false`). Mọi route `/social/facebook/*` (+ `PostableAccountIdsAsync`, job token) chỉ nhận BM Facebook → ID kênh YouTube qua route Facebook = 404.

Thông báo: bàn giao / thu hồi kênh → `asset_assigned` / `asset_returned` với đích `youtube_channel` (`NotificationTarget.YoutubeChannel` → `/assets/youtube/{id}`).

## Giao diện (`features/assets`)

- Sub-tab **YouTube** (`?tab=social&platform=youtube`, `youtube-channels-panel`): nút "Thêm kênh YouTube"; mô tả ở nút "i"; cột kênh (ảnh, tên, handle — thiếu khoá thì ID), người giữ (+ phòng ban; trống = "Chưa bàn giao"), số liệu gộp (viết gọn `ytCompact`, rê chuột ra số đầy đủ), cập nhật (lỗi chữ đỏ), trạng thái / "Đồng bộ lỗi"; hộp cảnh báo kênh đồng bộ lỗi / chưa có khoá (`youtube-no-key-alert`: admin có nút "Cấu hình khoá" → `/system?tab=config&section=youtube`, người khác thấy "Liên hệ quản trị viên"). Trang thẻ `/social/youtube`: [assets-social-platforms.md](assets-social-platforms.md).
- Trang `/assets/youtube/$channelId` (`youtube-channel-page`): thông tin + số liệu + giờ đồng bộ + lỗi + link YouTube; danh sách video (`youtube-video-list`, tìm / sắp xếp / phân trang BE); cột phải `youtube-channel-side` (người giữ, bàn giao / thu hồi cho HR, thông tin quản lý, lịch sử giữ — HR). HR có Sửa (`youtube-channel-form-dialog`) / Ngừng dùng.
- Chi tiết video: sheet `youtube-video-sheet`, nhớ trên `?video=`; trình phát `youtube-nocookie.com/embed` (CSP `frame-src` đã cho phép), mô tả chữ thuần, thẻ, link + sao chép link.
- Người giữ vào kênh từ tab **Của tôi** (bấm dòng); nút "Đăng bài" ở đó chỉ hiện khi giữ BM Facebook. Hồ sơ nhân viên / tổng quan ghi "tài khoản MXH" thay "BM".

## Test

`YouTubeRulesTests` (link / handle / ID, ISO 8601, chặn bấm dồn, lỗi). `scripts/dev/youtube-e2e.ts` (máy chủ YouTube giả) — [e2e/business-2.md](../architecture/e2e/business-2.md).

Ảnh bìa, lịch sử số liệu theo ngày, mức tăng 7 ngày, biểu đồ tăng trưởng (`GET /{id}/stats`): [assets-social-youtube-stats.md](assets-social-youtube-stats.md) (TEST-301).

Không làm: đăng video, YouTube Analytics, nội dung bình luận, video riêng tư / không công khai.
