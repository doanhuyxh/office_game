# Tài khoản mạng xã hội + đăng bài (module Assets)

> Nguồn sự thật là code: `backend/src/Modules/Assets/` (`Domain/Social*.cs`, `Features/Social*.cs`, `Infrastructure/FacebookGraph.cs`, `SocialService.cs`), FE `features/assets` (tab MXH) + `features/social` (trang `/social/<nền tảng>`). Về [assets.md](assets.md) · [README.md](README.md).

## Phạm vi (chủ dự án chốt 2026-11-09)

- Loại tài sản thứ 3 cạnh thiết bị / dịch vụ: **tài khoản mạng xã hội**. Làm **Facebook Business Manager trước** (công ty có nhiều BM); Zalo OA / TikTok để sau (Zalo cá nhân không có API; TikTok chưa kiểm duyệt app chỉ đăng riêng tư).
- Mỗi BM lưu trong DB và **bàn giao cho một nhân viên cụ thể**; người giữ đăng bài thẳng từ hệ thống lên các Fanpage của BM.
- Không lưu mật khẩu Facebook. Lưu **token System User** (mã hoá AES-GCM bằng `Encryption__Key`, `IFieldEncryptor`) — ngoại lệ có chủ đích so với "không lưu bí mật" của Tài sản. Token chỉ ghi, không bao giờ trả ra API; lịch sử sửa (`[Audited]`) tự che vì tên cột kết thúc `Encrypted`.

## Dữ liệu (schema `assets`, migration `AssetsSocialAccounts`)

| Bảng | Cột chính |
| --- | --- |
| `social_accounts` `[Audited]` | `Platform` (Facebook), `Name`, `ExternalId` (ID BM, chữ số, duy nhất khi có), `LoginHint` (email / SĐT quản trị), `OwnerDepartmentId`, `Status` (Active / Disabled), `HolderEmployeeId`, `TokenEncrypted`, `TokenStatus` (None / Valid / Invalid), `TokenError`, `TokenCheckedAt`, `TokenOwnerName`, `TokenPermissions` (jsonb) / `TokenPermissionsError`, `PagesSyncedAt` |
| `social_account_assignments` | lịch sử bàn giao: chỉ thêm / đóng (`AssignedAt/By`, `ReturnedAt/By`, ghi chú) |
| `social_pages` | Fanpage đồng bộ từ BM: `ExternalId`, `Name`, `Category`, `Link`, `PictureUrl`, `TokenEncrypted` (page token), `IsActive` (false = không còn trong BM, giữ cho lịch sử). Duy nhất `(AccountId, ExternalId)` |
| `social_posts` | `Message`, `Link`, `ScheduledAt` (null = đăng ngay), tác giả (user / employee / tên), `EditedAt` / `EditedByName`. Sửa được khi chưa trang nào được gửi đi — [assets-social-post-edit.md](assets-social-post-edit.md). `DeletedAt` / `DeletedByName` = xoá mềm — [assets-social-post-delete.md](assets-social-post-delete.md) |
| `social_post_targets` | mỗi trang một dòng: `Status` Pending → Publishing → Published / Failed; Pending → Cancelled. `DueAt`, `Attempts`, `ExternalPostId`, `Permalink`, `Error`, `Cancelled*` |
| `social_page_posts` | bài viết hiện có của trang, đồng bộ từ Facebook (100 bài mới nhất + số tương tác) — [assets-social-page-posts.md](assets-social-page-posts.md) |
| `social_media` | ảnh / video S3 `assets/social/{yyyyMM}/{id}/…`: xin link → PUT → xác nhận (HEAD); gắn `PostId` khi tạo bài (tệp ≤ 2 ngày); không gắn bài → job dọn (TEST-209) |

Trạng thái bài tính từ các đích (`SocialRules.PostStatus`): Đang đăng › Chờ đăng › Đã đăng / Lỗi một phần / Lỗi / Đã huỷ.

## Quyền

| Ai | Được |
| --- | --- |
| HR / admin | Quản lý BM (thêm, sửa, token, đồng bộ, bàn giao / thu hồi, ngừng dùng); đăng lên mọi trang của BM đang dùng; xem / huỷ / đăng lại mọi bài |
| Người đang giữ BM | Đăng lên trang của BM đó; xem / huỷ / đăng lại bài trên trang của mình (kể cả bài HR đăng) |
| Nhân viên khác | Không thấy trang, đăng → 403; bài của người khác → 404 |
| Token AI | Không mở (route `/api/assets/social/*` không có trong danh sách cho phép của `AccessTokenAuth`) |

Thu hồi BM → huỷ bài **đang chờ** của người bị thu hồi trên các trang của BM (ghi lý do); bài HR vẫn chờ. Ngừng dùng (phải thu hồi trước) → huỷ mọi bài chờ. Người bị thu hồi vẫn xem bài mình đã đăng.

## Facebook Graph API (`FacebookGraph`, mặc định `v23.0`)

- Token đi qua header `Authorization: Bearer` (không nằm trong URL → không lọt log HTTP). Phân trang `/me/accounts` bằng cursor `after`, **không** theo link `next` (link đó chứa token).
- Lưu / thay token → `GET /me` + `GET /me/accounts?fields=…,access_token` + `GET /me/permissions` (quyền của token — [assets-social-permissions.md](assets-social-permissions.md)) → lưu trang + page token. Trang thiếu `access_token` → `canPost = false` ("Thiếu quyền đăng"). Lỗi Facebook → `TokenStatus = Invalid` + lý do (vẫn lưu token); lỗi mạng / lỗi tạm thời không đổi trạng thái. Đồng bộ lại cùng dữ liệu không sinh dòng nhật ký "Sửa": quyền chỉ gán khi khác theo nội dung (`SocialRules.SamePermissions`, jsonb đã bị Postgres sắp lại khoá), page token chỉ mã hoá lại khi token giải mã khác token mới, `TokenCheckedAt` / `PagesSyncedAt` gắn `[AuditIgnore]` (TEST-327).
- Đăng: chỉ chữ / link → `/{page}/feed`; 1 ảnh → `/photos` (`url`, `caption`); nhiều ảnh (≤ 10) → `/photos published=false` từng ảnh rồi `/feed` + `attached_media[i]`; 1 video (≤ 1 GB) → `graph-video…/{page}/videos` (`file_url`). Facebook tự tải tệp từ link S3 có hạn 2 giờ. Sau đó `GET /{id}?fields=permalink_url` (tương đối → thêm `https://www.facebook.com`).
- Cấu hình tuỳ chọn (không cần `.env`): `Facebook__GraphUrl`, `Facebook__VideoUrl`, `Facebook__ApiVersion`, `Facebook__TokenCheckInterval` — chỉ đổi khi test (máy chủ giả, rút chu kỳ job).

## Job `SocialPublishJob` (Api, 30 giây hoặc ngay khi có bài "Đăng ngay" / đăng lại — `SocialPublishSignal`; giả định một instance)

- Nhận đích nguyên tử (Pending → Publishing, `Attempts + 1`) rồi gọi Graph.
- Chỉ tự thử lại (1 rồi 5 phút, tối đa 3 lần) khi chắc Facebook chưa nhận (429, mã 4 / 17 / 32 / 341 / 613, không kết nối được); 5xx / mã 1 / 2 / hết giờ chờ → Lỗi "không rõ kết quả"; 368… → Lỗi ngay. Lỗi ngoài dự kiến → Lỗi ngay + chuông; đích kẹt > 15 phút → Lỗi + chuông; huỷ chỉ đích còn Chờ; video timeout riêng 10 phút; job dọn ảnh / video không dùng — [assets-social-publish-safety.md](assets-social-publish-safety.md) (TEST-209).
- Lỗi token (190, 102) → BM "Token lỗi" + báo người giữ + HR + Quản trị viên (hàm chung; job kiểm tra token mỗi 5 giờ — [assets-social-token-check.md](assets-social-token-check.md)). Thiếu quyền (10 / 200) chỉ lỗi bài.
- Đăng thất bại → chuông `social_post` cho người đăng (chỉ app).

## Chi tiết

- [assets-social-api.md](assets-social-api.md) — endpoint Facebook, front-end, test và việc chưa làm.
