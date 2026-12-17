# Route API và trang front-end

> Nguồn sự thật: `MapEndpoints` của từng module, `frontend/src/routes/router.tsx`. Cột "token AI" chỉ tóm tắt — danh sách đúng là `AllowedPrefixes` / `AllowedExact` trong `BuildingBlocks/Auth/AccessTokenAuth.cs` (đặc tả: Sổ tay `TEST`, trang API 11.3); route ngoài allowlist → 403. Kiến trúc chung: [architecture.md](architecture.md). Về [AGENTS.md](../../AGENTS.md).

## Route API

| Tiền tố | Module | Tài liệu |
| --- | --- | --- |
| `/api/auth/*` | Identity | [business/auth.md](../business/auth.md) |
| `/api/org/*` | Organization | [business/organization.md](../business/organization.md), hồ sơ cá nhân `/api/org/profile/*` [business/profile.md](../business/profile.md) |
| `/api/attendance/*` | Attendance | [business/attendance.md](../business/attendance.md), [business/attendance-corrections.md](../business/attendance-corrections.md), [business/attendance-overtime.md](../business/attendance-overtime.md) |
| `/api/notifications/*` | Notification (chuông, `/unread-count`, `/read-all`, `/preferences`, `/push-tokens`, `/events`; `/webhook` GET / PUT / DELETE + `/rotate` / `/test` webhook agent — chỉ web, handler trả 403 với token AI dù `POST /api/notifications/` nằm trong allowlist) | [business/notifications.md](../business/notifications.md), [business/agent-team-webhook.md](../business/agent-team-webhook.md) |
| `/api/contracts/*` | LaborContracts | [business/contracts.md](../business/contracts.md), ký điện tử [business/contracts-esign.md](../business/contracts-esign.md) |
| `/api/payroll/*` | Payroll (bảng lương, phiếu lương) | [business/payroll.md](../business/payroll.md) |
| `/api/approval/*` | Approval (`/delegations` = uỷ quyền duyệt) | [business/approval.md](../business/approval.md), [business/approval-delegation.md](../business/approval-delegation.md) |
| `/api/leave/*` | Leave | [business/leave.md](../business/leave.md) |
| `/mcp`, `/.well-known/oauth-*` | host OfficeHub.Mcp (máy chủ MCP cho AI, gọi lại `/api/*` bằng token; OAuth discovery) | [business/mcp.md](../business/mcp.md) |
| `/api/oauth/*` | Identity (OAuth cho ứng dụng AI) | [business/mcp-oauth.md](../business/mcp-oauth.md) |
| `/rt/hub/office`, `/rt/voice/token` | Realtime | [business/office.md](../business/office.md) |
| `/rt/screens/{roomId}/{token}`, `/rt/screens/doc/*` | Realtime (màn hình chiếu trong phòng: ảnh bot / tài liệu, link có token) | [business/office.md](../business/office.md) |
| `/rt/internal/{bot-move,office-places,bot-screen,chat-message,bot-activity,bot-activity-feed}` | Realtime — chỉ Mcp / Api gọi, khoá `X-Chat-Key`, nginx chặn từ ngoài | [env-internal.md](env-internal.md), `business/office-bots-*.md` |
| `/rt/hub/chat` | Realtime (`ChatHub`, tin nhắn cho cả web) | [business/chat.md](../business/chat.md) |
| `/api/branding`, `/api/branding/logo` | Module Settings (TEST-261) — **ẩn danh**: tên + link logo công ty, logo → 302 link S3 tạm; miễn cổng 2FA / mật khẩu tạm | [ops.md](ops.md) |
| `/api/reports/*` | Reporting (Excel, tiền tăng ca / phép) | [business/reports.md](../business/reports.md) |
| `/api/meetings/*` | Meetings (đặt phòng họp; `/sessions` phiên họp agent — token AI chỉ GET + `POST /sessions/{id}/pass\|assign` (TEST-75), `/agent-settings` trần — chỉ admin, ngoài allowlist token AI; `/agent-bots` danh sách bot cho hộp thoại "Họp với AI" — cookie người thật, TEST-83; `/internal/live` phiên đang họp cho Realtime — khoá `X-Chat-Key`, nginx chặn từ ngoài, TEST-76) | [business/meetings.md](../business/meetings.md) · [business/meetings-agents.md](../business/meetings-agents.md) · [business/meetings-agents-3d.md](../business/meetings-agents-3d.md) |
| `/api/documents/*` | Documents (kho tài liệu, dự án; `/admin/*` chỉ HR) | [business/documents.md](../business/documents.md) |
| `/api/projects/*` | Projects (dự án, thành viên, phân bổ, ngày công, mốc, việc (+ `POST /{id}/tasks/bulk` thao tác hàng loạt), bình luận — `DELETE /comments/{id}` chỉ người viết; `?departmentId=`, `GET /{id}/appendix` tab Phụ lục, nhân viên phòng ban tham gia xem chỉ đọc; thấy: thành viên / HR / quyền Xem tài chính). Token AI: đọc dự án / việc / ngày công, tạo / sửa / chuyển việc, bình luận + tệp, `/dependencies`, `/followers`, `PUT /{id}/guide\|description`; còn lại 403. Thêm: `/change-requests` (CR), `/activity`, `/upload-links`, `/agent-settings` (admin). `/internal/*` chỉ Realtime gọi (TEST-119: `POST /internal/bot-waiting` việc bot chờ người, khoá `X-Chat-Key`, không cookie; nginx web trả 404). `/{id}/wiki*` sổ tay dự án (TEST-215: cây, tìm, trang, phiên bản, khoá, xoá — token AI chỉ đọc / tìm / tạo / sửa / nối thêm / di chuyển (TEST-254), [business/projects-wiki.md](../business/projects-wiki.md)). `/public/upload-links/{token}*` (TEST-175): ẩn danh, chỉ token link, rate-limit theo IP — [business/projects-comment-upload-links.md](../business/projects-comment-upload-links.md). `/{id}/wiki/shares` + `/public/wiki-shares/{token}*` chia sẻ sổ tay ra ngoài — [projects-wiki-share.md](../business/projects-wiki-share.md). `/api/documents/projects*` đã bỏ | [business/projects.md](../business/projects.md), [business/office-bots-attention.md](../business/office-bots-attention.md) |
| `/api/sales/*` | Sales (khách, cơ hội, hợp đồng bán, đợt thu, công nợ; thấy theo người phụ trách + cấp dưới + quyền Xem tài chính; token AI chỉ GET đọc — TEST-77) | [business/sales.md](../business/sales.md) |
| `/api/finance/*` | Finance (quỹ, sổ thu chi, khoá sổ, đề nghị chi; quyền theo **chức vụ** qua `RequireFinance`, không theo vai trò; token AI chỉ GET đọc — TEST-78; `/dashboard` Tổng quan giám đốc — token AI 403, TEST-220; `/forecast`, `/forecast/settings`, `/recurring` dự báo dòng tiền 13 tuần — token AI 403, TEST-221) | [business/finance.md](../business/finance.md) · [business/finance-dashboard.md](../business/finance-dashboard.md) · [business/finance-forecast.md](../business/finance-forecast.md) |
| `/api/assets/*` | Assets (thiết bị, dịch vụ / ghế, rà soát quyền, kiểm kê, Excel, biên bản, ảnh / hoá đơn; ghi = `AuthPolicies.Hr`, trừ xác nhận biên bản) · `/api/assets/social/facebook/*` (TEST-207 — mỗi nền tảng MXH một tiền tố; `accounts` = HR; `pages` / `media` / `posts` / `targets` = HR + người giữ BM; `pages/{id}` + `/posts` + `/sync-posts` chi tiết Fanpage = HR + người giữ, khác 404 — TEST-206) · `/api/assets/social/youtube/channels` (TEST-297: thêm / sửa / giao = HR; danh sách HR = mọi kênh, khác = kênh mình giữ; chi tiết, video, đồng bộ = HR + người giữ, khác 404) | [business/assets.md](../business/assets.md), [business/assets-review.md](../business/assets-review.md), [business/assets-handover.md](../business/assets-handover.md), [business/assets-social.md](../business/assets-social.md) |
| `/api/chat/*` | Chat (kênh Office / phòng / 1-1, tệp đính kèm; `/internal/*` chỉ Realtime, khoá `X-Chat-Key`. Token AI chỉ **bot**: hội thoại, đọc / gửi tin + `read`, `uploads` (+ `/screen`, huỷ), `/attachments/{id}(/preview)`; không tìm, cảm xúc, sửa / xoá tin, `/url`) | [business/chat.md](../business/chat.md) |
| `/api/news/*` | Bảng tin (bài viết + bình luận + cảm xúc; `/admin/*` = `AuthPolicies.Hr`; token AI chỉ `GET /feed`, `GET /posts/*` và `POST /posts` — đăng bài, Api kiểm admin / HR / chức vụ có cờ `PostNewsViaAi`, TEST-265) | [business/news.md](../business/news.md) |

## Chi tiết

| File | Nội dung |
| --- | --- |
| [routes-system.md](routes-system.md) | Route API: branding, `/api/system/*`, audit, transcript, ai-usage |
| [routes-pages.md](routes-pages.md) | Danh sách trang FE, guard, component |
