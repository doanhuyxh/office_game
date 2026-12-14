# Kết nối AI — thiết bị · IP (TEST-290)

> Phần tiếp của [mcp-oauth.md](mcp-oauth.md). Code: `BuildingBlocks/Http/UserAgents.cs` (test `tests/OfficeHub.Architecture.Tests/UserAgentsTests.cs`), `Modules/Identity/…/Features/OAuth/OAuthEndpoints.cs`, `Infrastructure/AccessTokenHandler.cs`, `Modules/Audit/…/Infrastructure/AiAuditPipeline.cs`, FE `features/ai-access/components/device-cell/`.

## Giới hạn

OAuth / HTTP không gửi tên máy. "Thiết bị" chỉ suy ra từ **User-Agent** (ứng dụng / trình duyệt + hệ điều hành) cộng với **IP**. IP đúng nhờ TEST-289 (IP thật sau Cloudflare, [commands-deploy.md](../architecture/commands-deploy.md)).

## Hàm dùng chung `UserAgents` (BuildingBlocks)

- `Clean(ua)`: bỏ ký tự điều khiển, cắt ≤ 300 (`MaxLength`), rỗng → null. Module Projects (link tải lên, lượt xem wiki chia sẻ) dùng bản này (trước là `UploadLinkRules.CleanUserAgent`).
- `Original(ua)`: bóc phần bọc `OfficeHub.Mcp (<UA gốc>)` rồi `Clean`. Mọi chỗ lưu UA của token AI dùng hàm này. Mcp bọc UA client ở **mọi** lệnh gọi Api thay client: tool (`OfficeHubApi.WrapUserAgent`) và kiểm tra token (`BearerGate` → `/api/auth/me`).
- Lệnh Mcp tự gọi (báo hiện diện bot, `BotPresenceReporter`) gửi `UserAgents.McpInternal` = `OfficeHub.Mcp/internal` (`IsMcpInternal`): nhật ký ghi nhãn "OfficeHub MCP (nội bộ)", và **không** ghi đè `LastUserAgent` của grant (chỉ `LastUsedAt` + `LastIp`).
- `Label(ua)`: nhãn ngắn, tính lúc đọc (DTO) nên sửa luật nhận diện áp dụng cả dòng cũ:
  - `claude-code/…` / `claude-cli/…` → "Claude Code 2.1"; Electron có `Claude/…` → "Claude Desktop 0.14"; `Claude-User` → "Claude".
  - Trình duyệt (`Mozilla/…`): Edge / Opera / Firefox / Chrome (major) / Safari (`Version/` major.minor).
  - `node`, `node-fetch`, `undici` → "Node.js"; thư viện quen (`python-httpx`, `python-requests`, `aiohttp`, `curl`, `Go-http-client`, `okhttp`, `axios`…) → chỉ tên.
  - Hệ điều hành (nếu có trong UA): Windows, Android, iOS, ChromeOS, macOS (`Mac OS X` / `darwin`), Linux → nối " · macOS".
  - Không nhận ra → đoạn đầu UA tới dấu cách (≤ 40 ký tự).

## Ứng dụng đã kết nối (`identity.oauth_grants`, migration `OAuthGrantDevice`)

- Cột mới: `oauth_codes.Ip` / `UserAgent`; `oauth_grants.CreatedIp` / `CreatedUserAgent` / `LastIp` / `LastUserAgent` (IP ≤ 64, UA ≤ 300, đều nullable).
- `POST /api/oauth/authorize` (bấm "Cho phép" trên trình duyệt) lưu IP + UA vào mã. `/oauth/token` (`authorization_code`) chép sang grant; mã không có (mã tạo trước bản này) → IP + UA của chính lần gọi `/token`. Lý do: với Claude web, `/token` gọi từ máy chủ Anthropic — lúc bấm "Cho phép" mới đúng "ai tạo kết nối".
- `AccessTokenHandler`: chỗ cập nhật `LastUsedAt` (tối đa mỗi 5 phút) ghi thêm `LastIp` / `LastUserAgent` trong cùng lệnh `ExecuteUpdate`. Refresh token không đổi hai cột này.
- `GET /api/oauth/grants` → `GrantDto` thêm `createdDevice`, `createdIp`, `createdUserAgent`, `lastDevice`, `lastIp`, `lastUserAgent` (grant cũ → null).

## Hoạt động gần đây (`audit.ai_requests`, migration `AiRequestUserAgent`)

- Cột `UserAgent` (≤ 300) ghi trong `AiAuditStartupFilter` bằng `UserAgents.Original` (đã bóc phần bọc Mcp).
- `GET /api/audit/ai-requests` → `AiRequestDto` thêm `device`, `userAgent`.

## FE (`/ai-access`)

- Cột **"Thiết bị · IP"** (`DeviceCell`) ở bảng "Ứng dụng đã kết nối" và bảng hoạt động (thay cột IP): dòng chính nhãn thiết bị, dòng phụ IP mono; rê chuột → UA đầy đủ, kèm thiết bị / IP lần dùng cuối nếu khác lúc tạo. Không có dữ liệu → "—".
- Quyền không đổi: người dùng chỉ xem grant / nhật ký của mình (HR "Toàn công ty" như cũ).

E2E: `scripts/dev/ai-device-e2e.ts` (chỉ DB tạm, [e2e/ai-2.md](../architecture/e2e/ai-2.md)).
