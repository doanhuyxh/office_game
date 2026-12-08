# Tài khoản MXH — endpoint + giao diện + test

> Phần của [assets-social.md](assets-social.md) — endpoint Facebook, front-end, test và việc chưa làm.

## Endpoint Facebook (`/api/assets/social/facebook` — mỗi nền tảng một tiền tố, TEST-207: `SocialRules.FacebookApiPrefix`)

| Method | Path | Ai |
| --- | --- | --- |
| GET/POST | `/accounts` · GET/PUT `/accounts/{id}` | HR. POST nhận `token?` (kiểm tra + đồng bộ ngay) |
| PUT | `/accounts/{id}/token` `{ token }` · POST `/accounts/{id}/sync` | HR |
| POST | `/accounts/{id}/assign` `{ employeeId, note? }` · `/return` `{ note? }` · `/status` `{ status }` | HR |
| GET | `/pages` | trang người xem được đăng |
| POST | `/media` `{ fileName, size }` → presigned PUT · `/media/{id}/confirm` · GET `/media/{id}/url` | người có trang |
| GET/POST | `/posts?page=&pageSize=` (phân trang) · GET `/posts/{id}` | theo quyền ở trên |
| PUT | `/posts/{id}` (sửa bài còn chờ, body như tạo) | người đăng + HR; 409 khi đã / đang gửi đi (TEST-208) |
| POST | `/posts/{id}/cancel` → `{ post, cancelled, publishing }` (TEST-209) · `/targets/{id}/retry` | |
| DELETE | `/posts/{id}` · GET `/posts?deleted=true` · `/posts/counts` | xoá mềm: người đăng + HR; bài đã xoá chỉ HR xem (TEST-214) |
| GET | `/pages/{id}` · `/pages/{id}/posts` · POST `/pages/{id}/sync-posts` | HR + người giữ BM, khác → 404 (TEST-206) |

Kiểm tra bài (`SocialRules.ValidatePost`): có chữ / link / tệp; ≤ 63 206 ký tự; link http(s) và không kèm ảnh / video; 1–50 trang; ≤ 10 ảnh hoặc đúng 1 video; hẹn giờ từ +2 phút tới +180 ngày.

## Front-end

Mỗi nền tảng một trang + một sub-tab (TEST-207) — route, cấu trúc thư mục, cách thêm nền tảng: [assets-social-platforms.md](assets-social-platforms.md).

- `/assets?tab=social&platform=facebook` (HR): bảng BM → sheet chi tiết (token chỉ ghi + "Quyền của token" + hướng dẫn token System User, Đồng bộ trang, người giữ, trang, lịch sử). "Của tôi" + hồ sơ nhân viên + cảnh báo nghỉ việc hiện BM đang giữ.
- `/social/facebook/pages/$pageId`: chi tiết Fanpage + bài viết đồng bộ từ Facebook — [assets-social-page-posts.md](assets-social-page-posts.md).
- `/social/facebook` (menu Mạng xã hội → Facebook): trái soạn bài (chọn trang theo BM, nội dung, link hoặc ảnh / video tải thẳng S3, hẹn giờ giờ VN), phải danh sách bài + kết quả từng trang (link bài, lỗi, Đăng lại, Huỷ); tự làm mới 4 giây khi đang đăng.

## Test

`SocialRulesTests` · `scripts/dev/social-e2e.ts` (máy chủ Graph giả trong cùng tiến trình, PUT S3 — thật hoặc RustFS tạm) 199/199 trên DB + S3 tạm 2026-12-01 (TEST-209) — [e2e.md](../architecture/e2e.md). **Chưa thử với Facebook thật** (cần chủ dự án tạo app + System User token) và chưa thử tay giao diện trên trình duyệt.

## Chưa làm

Zalo OA, TikTok, Instagram; nội dung bình luận (chỉ có số đếm — TEST-206); `appsecret_proof` (đừng bật "Require App Secret" trong app Meta); BM chưa có trong Rà soát quyền / Excel.
