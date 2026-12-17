# Kênh YouTube: ảnh bìa, lịch sử số liệu, mức tăng 7 ngày, biểu đồ (TEST-301)

> Về [assets-social-youtube.md](assets-social-youtube.md) (kênh, đồng bộ, API chung) · [assets-social-platforms.md](assets-social-platforms.md) (trang `/social/youtube`). Chủ dự án chốt 2026-12-17: **giữ lịch sử vĩnh viễn**, làm luôn biểu đồ tăng trưởng ở trang chi tiết kênh.

## Dữ liệu (migration `AssetsYouTubeBannerStats`)

- `social_youtube_channels.BannerUrl` (≤ 1000, null = kênh không đặt ảnh bìa) — lấy `brandingSettings.image.bannerExternalUrl` trong **cùng lệnh** `channels.list` (thêm part `brandingSettings`, vẫn 1 đơn vị quota). Chỉ nhận link `https://` tuyệt đối (`YouTubeRules.IsHttpsUrl`), khác → null.
- `social_youtube_channel_stats` (`SocialYouTubeChannelStat`): `AccountId` (FK `social_accounts` cascade), `Date` (`date`, ngày giờ VN theo `AssetClock.Today`), `SubscriberCount` (null = ẩn), `ViewCount`, `VideoCount`; unique `ux_social_youtube_channel_stats_account_date`. Không job dọn — giữ vĩnh viễn (~365 dòng / kênh / năm).
- Migration khởi tạo: kênh đã đồng bộ thành công → một dòng ngày `SyncedAt` (giờ VN) từ số liệu đang có (`ON CONFLICT DO NOTHING`).

## Ghi (`YouTubeService.ApplyAsync`)

- Mỗi lần đồng bộ **thành công**: ghi / ghi đè dòng của hôm nay (lần sau trong ngày thay số). Đồng bộ lỗi → không ghi (giữ như số liệu kênh).
- Đổi sang kênh khác (`ClearAsync`) → xoá cả lịch sử theo ngày của kênh cũ.

## Mức tăng 7 ngày (`YouTubeRules.GrowthBaselineDate` / `Growth`)

- Mốc = ngày **muộn nhất** trong [ngày dữ liệu cuối − 14, ngày dữ liệu cuối − 7] có dòng; không có → mức tăng null (kênh mới < 7 ngày, hoặc lâu không đồng bộ — không so với số quá cũ).
- `…Growth7d = hiện tại − mốc` cho đăng ký / lượt xem / video; một trong hai null (ẩn đăng ký) → null; có thể âm (huỷ đăng ký, xoá video).
- Có trong mọi `YouTubeChannelDto` (danh sách + chi tiết): `bannerUrl`, `subscriberGrowth7d`, `viewGrowth7d`, `videoGrowth7d`.

## API biểu đồ

`GET /api/assets/social/youtube/channels/{id}/stats?days=` — HR + người đang giữ (khác → 404), không mở cho token AI. `days` mặc định 90, tối đa 730 (`ClampStatsDays`; thiếu / ≤ 0 → 90). Trả `[{date, subscriberCount, viewCount, videoCount}]` tăng dần theo ngày, tính lùi từ ngày có dữ liệu cuối; ngày không đồng bộ được thì không có dòng. Kênh chưa có lịch sử → `[]`.

## Giao diện

- Thẻ kênh `/social/youtube`: ảnh bìa trên cùng (`h-24` / `sm:h-32`, `object-cover`, lỗi tải → ẩn); dưới mỗi số liệu dòng "+N trong 7 ngày" (viết gọn, xanh `text-success` khi tăng, đỏ khi giảm, null → không hiện).
- Trang `/assets/youtube/$channelId`: ô số liệu có dòng mức tăng (số đầy đủ); khối **Tăng trưởng** (`youtube-growth-chart`) giữa phần đầu và danh sách video: chọn một số liệu (Người đăng ký / Lượt xem / Video — một trục Y) + khoảng 30 ngày / 90 ngày / 1 năm; đường SVG thuần `stroke-primary`, trục Y "đẹp" không ép gồm 0; trỏ chuột / chạm / phím ← → đổi ngày ở dòng số liệu (mặc định ngày mới nhất, kèm chênh lệch so với ngày đầu khoảng); bảng số liệu `sr-only`; < 2 điểm → "Chưa đủ số liệu để vẽ"; kênh ẩn đăng ký → báo "Kênh ẩn số người đăng ký". Ẩn khi chưa có khoá YouTube.
- `useElementWidth` chuyển từ `features/finance` ra `src/hooks/` (dùng chung biểu đồ SVG).

## Test

`YouTubeRulesTests` (mốc 7–14 ngày, null khi thiếu / quá cũ, hiệu số âm / null, `ClampStatsDays`, `IsHttpsUrl`). `youtube-e2e.ts` mục `[TEST-301]` (cần `PG_CONTAINER` để chèn ngày cũ + chạy lại SQL khởi tạo của migration).
