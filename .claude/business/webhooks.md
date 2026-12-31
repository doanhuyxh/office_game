# Webhook nhận dữ liệu (TEST-326)

> Mục lục: [index-ai.md](index-ai.md). Tương tự màn hình "Công cụ AI (MCP)" ([mcp.md](mcp.md)) nhưng cho chiều **dữ liệu đi vào** hệ thống.

## Phạm vi

Danh mục mọi endpoint nhận dữ liệu **không qua phiên đăng nhập của nhân viên** (cookie):

- endpoint `AllowAnonymous` (trình duyệt tự gửi, người ngoài có link `/u/{token}`);
- đường nội bộ giữa các host (`/api/*/internal/*`, `/rt/internal/*`) — chỉ mạng Docker, nginx (`frontend/nginx.conf`) trả 404 từ ngoài;
- cửa của agent-runner trên host Mcp (`/mcp/presence`, `/mcp/activity`, `/mcp/usage`, `/mcp/transcripts`) — Bearer token AI, chỉ tài khoản bot;
- webhook của bên thứ ba: nhận khách hàng do nhân viên tự cài (`/api/sales/public/webhooks/{id}` — [sales-webhooks.md](sales-webhooks.md)); cổng thanh toán… chưa có.

Không tính (mục "Không tính là webhook" trên màn hình, `WebhookCatalog.Excluded` kèm lý do): đăng nhập / 2FA / mật khẩu, OAuth,
branding, trang sổ tay chia sẻ (chỉ đọc + mở khoá), giao thức `/mcp` + metadata OAuth, hub SignalR / voice / màn hình phòng (cookie),
health check, và `/api/notifications/webhook` (cấu hình webhook **gửi ra** tới agent — [agent-team-webhook.md](agent-team-webhook.md)).

## Số endpoint: 23

| Nhóm | Endpoint |
| --- | --- |
| Công khai — trình duyệt / người có link (4) | `POST /api/csp-report` · `GET /api/projects/public/upload-links/{token}` + `POST …/uploads` + `POST …/comments` |
| agent-runner → Mcp (5) | `POST /mcp/presence` · `POST /mcp/activity` · `POST /mcp/usage` · `POST` + `GET /mcp/transcripts` |
| Mcp → Api / Realtime (9) | `POST /api/audit/internal/ai-usage` · `POST` + `GET /api/audit/internal/agent-transcripts` · `POST /rt/internal/bot-activity` · `chat-message` · `bot-move` · `GET office-places` · `POST bot-screen` · `bot-activity-feed` |
| Api → Realtime (1) | `GET /rt/internal/office-presence` (trạng thái văn phòng ảo cho trang Nhân viên — TEST-347) |
| Hệ thống ngoài — webhook nhân viên tự cài (1) | `POST /api/sales/public/webhooks/{id}` (khoá `X-Webhook-Key` riêng từng kết nối, không phải biến `.env`) |
| Realtime → Api (3) | `POST /api/chat/internal/rooms/{roomId}/members` · `POST /api/projects/internal/bot-waiting` · `GET /api/meetings/internal/live` |

Mỗi mục ghi: host, method, đường dẫn, bên gọi, phạm vi (công khai / nội bộ), cách xác thực + header + **tên** biến `.env` chứa khoá
(`Chat__RealtimeToApiKey`, `Chat__McpToApiKey`, `Chat__McpToRealtimeKey`, `Chat__ApiToRealtimeKey`, dự phòng `Chat__InternalKey` — **không bao giờ** giá trị),
tham số (path / query / body), phản hồi, giới hạn (body, rate limit), file mã nguồn.

## Nguồn sự thật + kiểm tra

- Catalog tĩnh ở back-end `backend/src/OfficeHub.Api/WebhookCatalog.cs`, trả qua `GET /api/system/webhooks` (chỉ `AuthPolicies.Admin`,
  ngoài allowlist token AI). Đặt ở BE (task gốc ghi catalog FE) để quyền xem kiểm ở back-end và test đối chiếu được trực tiếp với code.
- `tests/OfficeHub.Architecture.Tests/WebhookCatalogTests.cs` fail khi: file có `.AllowAnonymous()` chưa nằm trong `Sources` của mục nào
  (kể cả `Excluded`); hằng `const string` dạng `/api/…/internal/…`, `/rt/internal/…`, `/mcp/…` chưa có mục cùng `Path`; file `Sources`
  không tồn tại / không chứa đoạn cuối của đường dẫn; trùng id hoặc method + path; `AuthSettings` không phải tên biến `Section__Key`.
- Luật 10 [AGENTS.md](../../AGENTS.md): thêm / sửa / xoá endpoint loại trên → sửa catalog + file này (số endpoint, bảng nhóm) + Sổ tay `TEST`.

`POST /api/csp-report` ghi log nội dung báo cáo sau khi che query, `#` và chuỗi ≥ 40 ký tự (`CspReportLog`) để token link `/s/` không vào log.

## Màn hình

`/webhooks` — "Webhook nhận dữ liệu", menu nhóm **Quản trị** dưới "Hệ thống", chỉ admin (`PAGE_ROLES`). `features/webhooks/`: thẻ tổng
(số endpoint + danh sách loại trừ), ô tìm (tên, đường dẫn, mô tả, bên gọi, host), thẻ từng endpoint theo nhóm. Chỉ đọc, không gọi thử.
