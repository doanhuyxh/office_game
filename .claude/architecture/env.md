# Biến môi trường (`.env`)

> Về [commands.md](commands.md) · [AGENTS.md](../../AGENTS.md). Thêm biến → Settings có `ErrorMessage = "Thiếu X__Y trong .env"`, cập nhật `.env.example` + bảng dưới.

## Biến môi trường

Một file `.env` ở gốc repo cho BE + Docker Compose. `EnvLoader` dò ngược từ thư mục chạy và **dừng ở gốc git** (thư mục có `.git`): git worktree (agent-runner, `.claude/worktrees`) không đọc `.env` của repo chính — cần thì đặt `.env` / biến môi trường riêng cho worktree. Quy ước `Section__Key` ↔ `Section:Key`. Biến môi trường đã có sẵn **không bị ghi đè** bởi `.env`. Thiếu biến bắt buộc → app dừng với thông báo `Thiếu <Tên__Biến> trong .env`.

| Biến | Bắt buộc | Ý nghĩa |
| --- | --- | --- |
| `App__Name`, `App__BaseUrl` | ✔ | Tên app; URL public (dùng trong link email mời/quên mật khẩu) |
| `ConnectionStrings__Default` | ✔ | Postgres (Npgsql). Thiếu → `Thiếu ConnectionStrings__Default trong .env` |
| `POSTGRES_DB/USER/PASSWORD` | compose | Chỉ cho container postgres |
| `Database__MigrateOnStartup` | – (mặc định true) | Tự chạy migration khi Api khởi động |
| `Seed__AdminEmail`, `Seed__AdminPassword`, `Seed__AdminFullName` | khi DB chưa có admin | Tạo admin đầu tiên |
| `DataProtection__KeysPath` | ✔ | Thư mục khoá mã hoá cookie. Api và Realtime **phải dùng chung**. Đường dẫn tương đối tính từ thư mục chứa `.env` |
| `Encryption__Key` | ✔ | Base64 của 32 byte (`openssl rand -base64 32`), AES-256-GCM cho trường nhạy cảm (lương, CCCD, số tài khoản, token MXH, secret webhook, transcript phiên agent trên S3 — TEST-144). **Mất khoá = mất dữ liệu đã mã hoá** → sao lưu cùng DB. Sai định dạng → app dừng. Đổi khoá → xoay bằng 2 biến dưới, không thay thẳng |
| `Encryption__KeyId` / `Encryption__PreviousKeys` | – | Xoay khoá (TEST-17): tên khoá hiện hành (mặc định `k1`, ghi vào mỗi giá trị `v2:<id>:…`) + khoá cũ chỉ để giải mã `id:base64;id:base64`. Quy trình ở [ops.md](ops.md#xoay-khoá-mã-hoá-trường). Transcript agent trên S3 không được mã hoá lại → giữ khoá cũ ≥ 90 ngày |
| `Office__TimeZone` | ✔ | Múi giờ tính công (`Asia/Ho_Chi_Minh`) |
| `Office__IpRanges` | – | CIDR, cách nhau dấu phẩy. Trống → mọi lần chấm công là "Remote". Ghi đè được trên trang Hệ thống → Cấu hình → IP văn phòng ([mục dưới](#cấu-hình-lưu-trong-db-test-41)) |
| `Office__InactiveMinutes` | – | Khai báo nhưng **chưa được code dùng** |

FE (`frontend/.env`, không có bí mật): `VITE_API_TARGET`, `VITE_RT_TARGET` (đích proxy khi dev), `VITE_SENTRY_DSN` (khai báo, chưa dùng). Không khai trong `.env`: `VITE_APP_COMMIT` / `VITE_APP_BUILD_TIME` do `frontend/Dockerfile` gán lúc build (`ARG GIT_SHA` / `BUILD_TIME`, `scripts/deploy.sh` truyền vào) — hiện ở Hệ thống → Vận hành ([ops.md](ops.md)).

**Kiểm tra key đúng/sai:** `GET http://localhost:5080/health/ready` thử kết nối Postgres, S3 (list `{KeyPrefix}files/`), SMTP. `/health` chỉ báo còn sống.

## Cấu hình lưu trong DB (TEST-41)

Admin sửa **S3 (file nghiệp vụ), SMTP, FCM, IP văn phòng** ở trang Hệ thống → Cấu hình (mục Hạ tầng → Lưu trữ (S3) / Email (SMTP), Thông báo → Thông báo đẩy (FCM), Chấm công → IP văn phòng; `?tab=config&section=s3|smtp|fcm|office-ips`; mục SMTP có khung "Đang dùng" + tình trạng kết nối, mục S3 có báo cáo dung lượng); lưu là có hiệu lực ngay (cache 30 giây, lưu thì xoá cache — client S3 / Firebase tự tạo lại). Nhóm đã lưu trong DB (`settings.system_settings`) **được ưu tiên hơn `.env`**; nhóm chưa lưu (hoặc bấm "Dùng lại .env") đọc biến dưới đây như cũ. Biến `.env` vẫn là mặc định và vẫn bắt buộc như bảng trên (`S3__Region/AccessKey/SecretKey/BucketFiles`, `Smtp__Host/FromEmail`) — app chưa khởi động được nếu thiếu, kể cả khi DB đã có cấu hình.

| Nhóm trong DB | Thay cho biến | Còn ở `.env` |
| --- | --- | --- |
| `s3` | `S3__Region`, `S3__ServiceUrl`, `S3__ForcePathStyle`, `S3__AccessKey`, `S3__SecretKey`, `S3__BucketFiles`, `S3__KeyPrefix`, `S3__PresignMinutes` (chỉ cho Api) | `S3__BucketBackup`, `S3__BucketWeb`, `BACKUP_S3_*` — container backup và script upload web **không** đọc DB |
| `smtp` | `Smtp__*` | — |
| `fcm` | `Firebase__CredentialsPath` (DB lưu nội dung service account JSON + project id) | `VITE_FIREBASE_*` của FE |
| `office_ips` | `Office__IpRanges` (DB thêm ghi chú từng dải; nhận IP đơn → /32, CIDR có bit host bị từ chối) | — |
| `telegram` | — (chỉ cấu hình trên trang: bật / tắt, chat id, bot token — [business/notifications-telegram.md](../business/notifications-telegram.md)) | `Telegram__ApiUrl` (tuỳ chọn, mặc định `https://api.telegram.org`; chỉ đổi khi test với máy chủ giả) |
| `youtube` | `YouTube__ApiKey` (TEST-298: bí mật `apiKey`, mục Tích hợp → YouTube `?section=youtube`; lần lưu đầu phải gõ khoá — không chép khoá `.env` vào DB; Kiểm tra = một lần `channels.list`, đạt → dò quyền hạn khoá TEST-299) | `YouTube__ApiUrl`, `YouTube__SyncInterval`, `YouTube__ProbeUrl` (chỉ đổi khi test) |
| `two_factor` | — (bảo mật, chỉ trên trang: phạm vi bắt buộc 2FA — [business/auth-2fa.md](../business/auth-2fa.md); chưa lưu = mặc định trong code) | — |
| `session` | — (bảo mật, chỉ trên trang: thời gian không hoạt động / thời hạn tối đa của phiên web — [business/auth-sessions.md](../business/auth-sessions.md); chưa lưu = 7 ngày, không giới hạn) | — |
| `password` | — (bảo mật, chỉ trên trang: chính sách mật khẩu + số lần sai / thời gian chặn — [business/auth.md](../business/auth.md); chưa lưu = ≥ 8 ký tự, số + chữ thường, 5 lần / 15 phút) | — |
| `company` | — (thông tin công ty + logo S3, chỉ trên trang — [ops.md](ops.md); chưa lưu = tên `App__Name`, không logo) | `App__Name` vẫn dùng cho email, mã QR 2FA |

Bí mật (secret key S3, mật khẩu SMTP, service account, khoá YouTube) mã hoá bằng `Encryption__Key` — mất khoá này thì phải nhập lại cấu hình. Realtime / Mcp không dùng các nhóm này (chỉ `.env`).

## Chi tiết

| File | Nội dung |
| --- | --- |
| [env-services.md](env-services.md) | S3, sao lưu, SMTP, LiveKit, Seq / Sentry, Diagnostics, `SystemTools`, `Chat__*`; S3 CORS (kho tài liệu) |
| [env-internal.md](env-internal.md) | `ALLOWED_HOSTS`, Facebook, Firebase, Realtime, Attendance reminders, `AccessTokens`, `Mcp__*`, biến compose |
