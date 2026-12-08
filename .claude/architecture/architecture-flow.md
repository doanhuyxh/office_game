# Kiến trúc: ranh giới module và luồng request

> Phần của [architecture.md](architecture.md) — ranh giới module, luồng request, cookie Api ↔ Realtime và host Api.

## Ranh giới và luồng request

```text
Trình duyệt (SPA :5173)
  ├─ /api/*  ──(Vite proxy dev | nginx VPS → container web prod)──▶ OfficeHub.Api ─▶ <M>Module endpoints ─▶ DbContext (schema riêng) ─▶ PostgreSQL
  │                                                     └─▶ IAccountService / IEmployeeDirectory (Contracts) giữa các module
  ├─ /mcp    ──(AI client, Bearer ohk_…)──▶ OfficeHub.Mcp ─▶ HTTP /api/* của Api bằng chính token đó (business/mcp.md)
  ├─ /.well-known/oauth-* ─▶ OfficeHub.Mcp (OAuth discovery); /oauth/authorize = trang FE; /api/oauth/* = Identity (business/mcp-oauth.md)
  └─ /rt/*   ──(WebSocket)──────────────────────────▶ OfficeHub.Realtime ─▶ Presence (RAM) — không ghi DB; ChatHub → /api/chat (lưu ở Api)
                                                          └─▶ HTTP GET Api /api/auth/me (kiểm tra phiên, cookie người dùng)
```

- FE và API **cùng origin** (dev: Vite proxy; prod: nginx VPS → container `web` chia `/api`, `/rt`, `/livekit`) → cookie đăng nhập dùng được cho cả `/api` và `/rt`, không cần CORS.
- **Cookie dùng chung 2 host**: Api cấp cookie `officehub.auth` (scheme `Identity.Application`); Realtime đọc lại nhờ cùng scheme, cùng tên cookie, cùng thư mục khoá `DataProtection__KeysPath`, application name `OfficeHub` (`AuthCookie.cs`, `HostingExtensions.cs`).
- **Chống CSRF** (`BuildingBlocks/Security/CsrfGuard.cs`, `UseCsrfGuard()` ở Api sau `UseCors` và ở Realtime trước `UseAuthentication`): request ghi (POST / PUT / PATCH / DELETE) và bắt tay WebSocket phải có `Sec-Fetch-Site` = `same-origin` / `none`; trình duyệt cũ không gửi header đó thì so `Origin` (rồi `Referer`) với `App__BaseUrl` + chính host của request; không có header nào (curl, script e2e) → cho qua. Bỏ qua request có `Authorization` (token AI) và endpoint có CORS riêng (`/api/oauth/register|token|revoke`). Bị chặn → 403 ProblemDetails `title: "csrf"`. Lý do: `SameSite=Lax` vẫn gửi cookie khi trang tấn công cùng site (subdomain khác của cùng tên miền) và form multipart không cần preflight.
- Không có message bus: module gọi nhau đồng bộ qua interface trong `*.Contracts` (DI scope cùng request): `IAccountService` (Identity), `IEmployeeDirectory` (Organization), `IApprovalService` + `IApprovalHandler` (Approval ← Leave, Attendance), `ILeaveCalendar` (Leave → Attendance), `IWorkCalendar` (Attendance → Leave, Reporting), `IAttendanceReports` (Attendance → Reporting), `ILeaveBalances` (Leave → Reporting), `ISalaryLookup` (LaborContracts → Reporting), `INotifier` (→ Meetings…). Realtime ↔ Api: Realtime gọi `/api/auth/me` (kiểm tra phiên) và `/api/chat/*` (lưu tin bằng cookie người dùng; cấp thành viên kênh phòng bằng khoá `Chat__RealtimeToApiKey` (trống = `Chat__InternalKey`; Mcp → Realtime dùng `Chat__McpToRealtimeKey`, TEST-29), [business/chat.md](../business/chat.md)). Realtime cũng hỏi `/api/meetings/internal/live` mỗi 3 giây (cùng khoá chiều Realtime → Api) để bot dự họp agent đi vào phòng họp ([business/meetings-agents-3d.md](../business/meetings-agents-3d.md)). Đường nội bộ `/rt/internal/*` (Mcp → Realtime) và `/api/chat/internal/*`, `/api/meetings/internal/*`, `/api/projects/internal/*` (Realtime → Api), `/api/audit/internal/*` (Mcp → Api, khoá `Chat__McpToApiKey` — mức dùng AI theo phiên agent, TEST-134, [business/ai-monitoring.md](../business/ai-monitoring.md)) chỉ gọi trong mạng Docker: nginx container `web` trả 404 từ ngoài; Realtime kiểm khoá + giới hạn body (4 MB ảnh bot, 64 KB còn lại) ở middleware `UseInternalRouteGuard` **trước** khi đọc body; Api giới hạn 16 KB (TEST-18) ([business/office.md](../business/office.md)). Mcp ↔ Api: Mcp gọi `/api/*` với Bearer token của người dùng, Api chỉ cho các route trong `AccessTokenAuth.IsAllowed` ([business/mcp.md](../business/mcp.md)).
- FE: mọi query/mutation trả **401** → `onUnauthorized` (`App.tsx`) xoá cache và chuyển `/login?returnUrl=…`; query không retry khi 401.
- Business logic nằm ở back-end. FE chỉ hiển thị và điều hướng; `routes/guards.ts` và menu theo vai trò **không phải** lớp bảo mật.
- IP client: Api / Realtime dùng `ForwardedHeaders`, **chỉ tin proxy ở loopback / dải IP riêng** (`HostingExtensions.TrustedProxyNetworks` — mạng Docker) → `HttpContext.Connection.RemoteIpAddress` là IP thật sau nginx (nginx VPS gửi `X-Forwarded-For`, container `web` lọc qua `realip.conf` rồi gửi đúng một giá trị). Container `web` đặt cứng `X-Forwarded-Proto: https` (không chuyển tiếp giá trị client), cả ở `/rt/`. Dev qua Vite proxy → IP là localhost.
- Nén: container `web` (`frontend/nginx.conf`, mức `server`) nén **gzip** phản hồi JSON (`application/json`, `application/problem+json`, ≥ 1 KB, `gzip_proxied any`, `Vary: Accept-Encoding`) → `/api/*` (vd danh sách việc dự án ~800 KB → ~200 KB) — TEST-239. Nén **một chỗ** ở nginx: Api không bật `ResponseCompression` (gọi thẳng Api không nén). Đường stream tắt gzip: `/mcp` (SSE), `/rt/` (SignalR WebSocket), `/livekit/`; `/models/` tự đặt `gzip_types` riêng. E2E `scripts/dev/api-gzip-e2e.ts`.
- Cookie `officehub.auth` / `officehub.2fa`: ngoài Development luôn `Secure` (`PostConfigureAll<CookieAuthenticationOptions>` trong `AddOfficeHubDefaults`), kể cả request HTTP gọi thẳng cổng 7080. `AllowedHosts` (TEST-25): compose truyền `${ALLOWED_HOSTS:-*}` — mặc định không lọc (link email / OAuth đều lấy từ `App__BaseUrl`, không từ `Host`); bật bằng `ALLOWED_HOSTS=<APP_DOMAIN>;api;realtime;mcp;localhost` (tên container cho các host gọi nhau, `localhost` cho healthcheck) → Host khác trả 400.

## Host Api

`Program.cs` thứ tự: `EnvLoader.Load()` → `AddOfficeHubDefaults` → `AddOfficeHubFileStorage` → `AddOfficeHubEmail` → `AddOfficeHubAuthorization` → module `Register` → `UseOfficeHubDefaults` (ForwardedHeaders, ExceptionHandler, `/health`, `/health/ready`) → `UseAuthentication` → `UseTwoFactorEnrollmentGate` → `UseAuthorization` → `UseRateLimiter` → `/api` group → module `MapEndpoints`.

Hosted service khởi động: `IdentitySeeder` (migrate + roles + admin), `OrgMigrator`, `AttendanceSeeder` (migrate + ca mặc định).
