# Kiến trúc

> Nguồn sự thật là code. Về [AGENTS.md](../../AGENTS.md). Thiết kế dài hạn (cả phần chưa làm) ở `docs/ARCHITECTURE_V2.md` — tài liệu đó là **kế hoạch**, file này mô tả **code đang chạy**.

## Cây thư mục (rút gọn)

```text
backend/                         ASP.NET Core .NET 10 — solution OfficeHub.slnx
  src/OfficeHub.Api/             host REST: Program.cs liệt kê IModule[]; /api/*, /health, /openapi, /scalar
  src/OfficeHub.Realtime/        host SignalR: Hubs/OfficeRoomHub.cs, Simulation/(OfficeMap, Presence, OfficeLoop), Voice/
  src/OfficeHub.Mcp/             host MCP (/mcp) cho trợ lý AI: Tools/, Infrastructure/(OfficeHubApi, BearerGate) — không đọc DB
  src/BuildingBlocks/OfficeHub.BuildingBlocks/
    Configuration/               EnvLoader (.env), Settings.cs, AddValidatedOptions
    Hosting/HostingExtensions.cs AddOfficeHubDefaults (Serilog→Seq, Sentry, DataProtection, ForwardedHeaders), S3, Email
    Auth/                        AuthCookie (cookie dùng chung), Roles, ClaimNames, AuthPolicies, TwoFactorGate (admin / HR chưa bật 2FA → 403)
    Health/, Http/Validation.cs, Persistence/, Storage/(IFileStorage→S3), Email/(IEmailSender→SMTP), Security/(IFieldEncryptor AES-GCM), Office/OfficeNetwork
  src/Modules/                   Identity · Organization · Attendance · Approval · Leave · Notification (mỗi cái + .Contracts) · LaborContracts ← có nghiệp vụ
                                 Meetings ← đặt phòng họp · Chat ← tin nhắn (Office / phòng / 1-1, tệp S3 `chat/`) · Reporting ← báo cáo / Excel / quy ra tiền (không DB, chỉ đọc qua *.Contracts)
                                 Audit ← nhật ký AI (IStartupFilter) + lịch sử sửa (IChangeAuditSink ← interceptor [Audited] ở BuildingBlocks)
  tests/                         OfficeHub.Architecture.Tests, OfficeHub.Modules.{Attendance,Leave,Notification,LaborContracts}.Tests, OfficeHub.Modules.Identity.Tests, OfficeHub.{Realtime,Mcp}.Tests
frontend/                        React 19 + Vite + TS (bun) — chi tiết: conventions.md
shared/office-map.json           bản đồ văn phòng 3D, dùng chung FE (vẽ) + Realtime (kiểm tra sàn)
infra/                           docker-compose.dev.yml, docker-compose.yml (prod), backup/, livekit/
docs/ARCHITECTURE_V2.md          thiết kế + lộ trình (người đọc)
```

## Route API và trang front-end

Bảng tiền tố `/api/*` → module và danh sách trang / guard: [routes.md](routes.md).

## Hạ tầng & tích hợp

- **PostgreSQL**: mỗi module một schema ([database.md](database.md)).
- **S3** (`IFileStorage`, AWSSDK.S3): key dưới `{S3__KeyPrefix}`; tải lên thẳng từ trình duyệt (presigned PUT) hoặc qua Api, đọc qua presigned GET. Thư mục theo module (tài liệu, chat, feed, finance, assets…).
- **Upload an toàn** (TEST-13, `Storage/FileTypes.cs`, `FileStorage.cs`): MIME do server suy từ **đuôi file theo danh sách cho phép** (không tin trình duyệt). Presigned PUT trỏ vào key tạm `files/uploads/<key>`; khi module xác nhận (`PromoteUploadAsync`) server **chép sang key chính**, xoá key tạm rồi kiểm cỡ + **chữ ký đầu file** trên bản đã chép (sai → xoá, 400) → link PUT còn hạn không tráo được file đã xác nhận. Presigned GET ép `Content-Type` theo đuôi; chỉ ảnh raster / PDF / video / âm thanh / chữ thuần được inline (HTML, XML, JSON phục vụ dạng `text/plain; charset=utf-8`; SVG luôn tải về — HTML trong kho tài liệu xem dựng thật qua Api `…/html` + CSP sandbox, xem `documents-security.md`). Upload qua Api (ảnh đại diện, file hợp đồng) kiểm chữ ký bằng `FileTypes.StreamMatches`. File Office người dùng tải lên (mẫu Word, Excel nhập nhân viên) qua `Documents/ZipGuard` (≤ 5.000 mục, ≤ 200 MB giải nén, tỉ lệ nén ≤ 200) + `MaxCharactersInPart`. Nên đặt **lifecycle S3 xoá `files/uploads/` sau 2 ngày** (PUT bỏ dở).
- **SMTP** (`IEmailSender`, MailKit): Identity gửi thẳng; thông báo đi qua hàng đợi trong DB (`EmailDispatcher`, [business/notifications.md](../business/notifications.md)).
- **LiveKit**: voice theo khoảng cách / phòng riêng ([business/office.md](../business/office.md)).
- **Log**: Serilog → console + Seq; Sentry bật khi có DSN.

## Vận hành

Trang Hệ thống → tab Vận hành (phiên bản, sao lưu, hàng đợi email, job nền `JobMonitor`): [ops.md](ops.md).

## Chi tiết

| File | Nội dung |
| --- | --- |
| [architecture-flow.md](architecture-flow.md) | Ranh giới module, luồng request, cookie Api ↔ Realtime, host Api |
| [architecture-cache.md](architecture-cache.md) | Dữ liệu phía client, cache phía server, đo số truy vấn DB / request (TEST-243) |
