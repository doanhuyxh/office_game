# Biến môi trường: S3, SMTP, LiveKit, log, chat

> Phần của [env.md](env.md) — biến `.env` của S3 / sao lưu / SMTP / LiveKit / log / chẩn đoán / khoá chat, và S3 CORS.

| Biến | Bắt buộc | Ý nghĩa |
| --- | --- | --- |
| `S3__Region`, `S3__AccessKey`, `S3__SecretKey`, `S3__BucketFiles` | ✔ | S3 cho file nghiệp vụ |
| `S3__ServiceUrl`, `S3__ForcePathStyle` | – | Để trống/false với AWS; điền khi dùng S3-compatible (RustFS, MinIO) |
| `S3__KeyPrefix` | – | Thư mục gốc trong bucket (bucket dùng chung dự án khác) |
| `S3__PresignMinutes` | – (5) | Hạn presigned URL |
| `S3__BucketBackup`, `S3__BucketWeb` | script | Dùng bởi `infra/backup/backup.sh`, `frontend/scripts/upload-web-s3.sh` |
| `BACKUP_AGE_RECIPIENT` | khuyên đặt | Khoá **công khai** age (`age1…`) mã hoá file sao lưu DB + khoá DataProtection (TEST-16). Tạo `age-keygen -o officehub-backup.key` trên máy cá nhân, khoá bí mật cất offline. Trống → DB không mã hoá + **không** sao lưu khoá DataProtection; trang Vận hành cảnh báo |
| `BACKUP_S3_ACCESS_KEY` / `BACKUP_S3_SECRET_KEY` | – | Access key S3 riêng cho container backup (chỉ quyền ghi `backup/`); trống = dùng key của app |
| `Smtp__Host`, `Smtp__FromEmail` | ✔ | SMTP (MailKit, timeout 15s mỗi lần gửi). `Smtp__Port/UseSsl/Username/Password/FromName` tuỳ chọn. Cổng 587 ↔ `UseSsl=false` (STARTTLS), 465 ↔ `UseSsl=true` |
| `Smtp__CheckCertificateRevocation` | – (true) | Kiểm tra thu hồi chứng chỉ TLS. Chủ dự án có thể đặt `false` trên máy dev macOS nếu Gmail báo "incomplete certificate revocation check" |
| `LiveKit__Url/ApiKey/ApiSecret` | – | Thiếu → voice trả 503. Secret < 32 ký tự → Realtime không khởi động |
| `LIVEKIT_NODE_IP` | `127.0.0.1` | Chỉ dev compose (`--node-ip`). Không đặt → LiveKit báo IP container, trình duyệt báo "Không kết nối được máy chủ voice". Test từ máy khác trong LAN → IP LAN + đổi `LiveKit__Url` theo |
| `Seq__Url`, `Seq__ApiKey`, `Sentry__Dsn` | – | Log / lỗi; trống = tắt |
| `Diagnostics__DbQueryStats` | – (true) | TEST-243: đếm câu truy vấn EF / request → thuộc tính `DbQueries`, `DbMs`, `Route`, `Auth` (cookie / token / anonymous) trên dòng log request; Development thêm header `Server-Timing: db;dur=…;desc="N queries"`. `false` = tắt hẳn ([architecture.md](architecture-cache.md#đo-số-truy-vấn-db--request-test-243)) |
| `Diagnostics__DbQueryWarnAt` | – (0 = tắt) | Request có ≥ N câu → dòng log request lên mức Warning (lọc nhanh trong Seq), không thêm dòng log mới |
| `SystemTools__LogsUrl`, `SystemTools__MailUrl` | – | Link trên trang **Hệ thống** (admin). Trống: log = `http://localhost:5341` (chỉ Development), mail suy từ `Smtp__Host` (localhost/mailpit → Mailpit :8025, Gmail → mail.google.com) |

## S3 CORS (kho tài liệu)

Kho tài liệu ([business/documents.md](../business/documents.md)) cho trình duyệt **PUT thẳng** lên bucket `S3__BucketFiles` bằng presigned URL → bucket cần CORS (không có: tải lên báo "Không gửi được file lên kho S3", `documents-e2e.ts` in ⚠). Xem / tải (GET) không cần CORS. **Chủ dự án đã bật CORS 2026-11-07.** Đổi domain → sửa `AllowedOrigins` trên bucket theo (2026-12-17: `office.lokid.me` → `officehub.io.vn`, chủ dự án đã thêm `https://officehub.io.vn`). JSON đã dùng (IAM user `OfficeHub` của app không có quyền `PutBucketCors`; sửa trong AWS Console → S3 → bucket → Permissions → CORS):

```json
[{ "AllowedOrigins": ["https://officehub.io.vn", "http://localhost:5173"], "AllowedMethods": ["PUT", "GET", "HEAD"],
   "AllowedHeaders": ["*"], "ExposeHeaders": ["ETag"], "MaxAgeSeconds": 3600 }]
```
