# Biến môi trường: Realtime, MCP, FCM, Facebook, YouTube, compose

> Phần của [env.md](env.md) — biến `.env` của Facebook, Firebase, Realtime, MCP, nhắc chấm công, token AI và biến chỉ dùng cho Docker Compose.

| Biến | Bắt buộc | Ý nghĩa |
| --- | --- | --- |
| `Chat__InternalKey` | ✔ | Khoá nội bộ Realtime ↔ Api cho module Chat (header `X-Chat-Key`, dùng để cấp quyền xem kênh chat phòng). Tối thiểu 32 ký tự (`openssl rand -base64 32`); **cả Api và Realtime phải cùng giá trị** (compose dùng chung `.env`). Thiếu / ngắn → Api và Realtime không khởi động ([business/chat.md](../business/chat.md)) |
| `Chat__McpToRealtimeKey` / `Chat__RealtimeToApiKey` | – | TEST-29: khoá riêng cho chiều Mcp → Realtime (`/rt/internal/*`, header `X-Internal-Key`) và Realtime → Api (`/api/chat/internal/*`, `/api/meetings/internal/*` — TEST-76, `/api/projects/internal/*` — TEST-119; header `X-Chat-Key`). Trống = dùng `Chat__InternalKey`; đặt thì ≥ 32 ký tự. Khi đã đặt, khoá chung không còn mở được chiều đó |
| `Chat__McpToApiKey` | – | TEST-134: khoá riêng chiều Mcp → Api (`/api/audit/internal/*` — mức dùng AI của phiên agent, header `X-Internal-Key`); đặt giống nhau ở Mcp + Api. Trống = `Chat__InternalKey`; đặt thì ≥ 32 ký tự |
| `ALLOWED_HOSTS` | – | Compose → `AllowedHosts` của Api / Realtime / Mcp (TEST-25). Trống = `*`. Bật: `<APP_DOMAIN>;api;realtime;mcp;localhost` — thiếu tên container thì các host gọi nhau bị 400 |
| `Facebook__GraphUrl` / `Facebook__VideoUrl` / `Facebook__ApiVersion` | – | Tuỳ chọn, mặc định `https://graph.facebook.com` / `https://graph-video.facebook.com` / `v23.0` — **không cần đặt** ở production; chỉ đổi khi test (trỏ máy chủ Graph giả, [assets-social.md](../business/assets-social.md)). Token BM nhập trên giao diện (mã hoá bằng `Encryption__Key`), không để trong `.env` |
| `YouTube__ApiKey` | – | TEST-297: API key Google Cloud (YouTube Data API v3) để đồng bộ kênh + video ở Tài sản → MXH → YouTube. TEST-298: admin đặt được trên Hệ thống → Cấu hình → YouTube (ưu tiên hơn biến này, có hiệu lực ngay — [env.md](env.md#cấu-hình-lưu-trong-db-test-41)). Trống cả hai = thêm kênh bằng ID UC…, không đồng bộ, UI báo "Chưa cấu hình khoá YouTube". Chỉ test: `YouTube__ApiUrl` (mặc định `https://www.googleapis.com/youtube/v3`), `YouTube__SyncInterval` (mặc định 6 giờ) — [assets-social-youtube.md](../business/assets-social-youtube.md) |
| `Firebase__CredentialsPath` | – | Đường dẫn file service-account JSON (Firebase Console → Project settings → Service accounts → Generate new private key) để gửi push FCM (chuông/Thông báo, Chat 1-1/phòng, Bảng tin). Đường dẫn tương đối tính từ thư mục chứa `.env`. Trống → **chỉ tắt push**, chuông/email vẫn chạy bình thường. Không commit file key (gitignore) |
| `Realtime__MapPath` | – | Mặc định `shared/office-map.json` |
| `Realtime__ApiBaseUrl` | – (`http://localhost:5080`) | Realtime gọi Api để kiểm tra phiên. Prod compose: `http://api:8080` |
| `Attendance__Reminders__Enabled`, `__Email`, `__GraceMinutes`, `__FlexibleAt`, `__NextMorningAt` | – (true, false, 30, 21:00, 08:00) | Nhắc quên chấm ra ([business/attendance-corrections.md](../business/attendance-corrections.md)) |
| `AccessTokens__Enabled`, `AccessTokens__RequestsPerMinute` | – (true, 120) | Công tắc kết nối AI toàn công ty; giới hạn request / phút / token |
| `Mcp__ApiBaseUrl`, `Mcp__TokenCacheSeconds` | – (`http://localhost:5080`, 30) | OfficeHub.Mcp gọi lại Api bằng token người dùng; prod compose: `http://api:8080` |
| `Mcp__RealtimeBaseUrl` | – (`http://localhost:5090`) | Mcp báo bot đang làm việc cho Realtime (hiện trong 3D, dùng khoá `Chat__InternalKey` — Mcp cũng cần biến này); prod compose: `http://realtime:8080` |
| `Realtime__SessionCheckSeconds` | – (30, tối thiểu 5) | Chu kỳ kiểm tra lại phiên người đang online |
| `APP_DOMAIN`, `HTTP_PORT`, `POSTGRES_HOST/PORT`, `SEQ_URL`, `SEQ_ADMIN_PASSWORD`, `SEQ_BIND` | prod | Chỉ cho `infra/docker-compose.yml`. Seq (`--profile logs`): `SEQ_URL=http://seq:5341` (mạng Docker nội bộ); `COMPOSE_PROFILES=logs` để `scripts/deploy.sh` / mọi lệnh compose đều tạo container Seq (thiếu → không có Seq, proxy logs báo 502); `SEQ_BIND` = địa chỉ mở giao diện `:5341` (mặc định `127.0.0.1`; proxy ở VPS khác qua Tailscale → IP Tailscale của máy chạy compose) |
| `LiveKit__ApiUrl` | – (suy ra từ `LiveKit__Url`) | URL HTTP nội bộ tới API LiveKit; prod compose đặt `http://livekit:7880` |
