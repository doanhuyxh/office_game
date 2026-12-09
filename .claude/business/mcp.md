# Kết nối AI (MCP)

> Nguồn sự thật là code: `backend/src/OfficeHub.Mcp/`, `BuildingBlocks/Auth/AccessTokenAuth.cs`, `Modules/Identity/…/AccessToken*`, `frontend/src/features/ai-access/`. Về [README.md](README.md).

Nhân viên dùng trợ lý AI của mình (Claude web / Desktop / điện thoại, Claude Code, Cursor, Codex, GitHub Copilot — VS Code / Visual Studio / JetBrains / Copilot CLI) để thao tác với OfficeHub thay cho web. AI chạy **đúng quyền của người dùng**, không hơn.

## Quyết định đã chốt (2026-11-06, đừng đề xuất lại)

- Client: Claude, Cursor, Codex, GitHub Copilot (thêm 2026-11-06). Hai cách: **Đăng nhập OAuth** (khuyên dùng, bắt buộc với claude.ai / Desktop / điện thoại) và **token cá nhân (PAT)** dán vào header → OAuth, nhật ký, quản trị HR: [mcp-oauth.md](mcp-oauth.md).
- **Cho ghi**: chấm công, gửi đơn nghỉ / tăng ca / giải trình, huỷ đơn, duyệt / từ chối (quản lý / HR).
- **Hợp đồng, lương và thông tin cá nhân nhạy cảm ẩn hoàn toàn**: không tool, và token bị chặn ở Api (`/api/contracts/*`, `/api/payroll/*`, `/api/org/profile/*` — CCCD, ngân hàng, địa chỉ → 403).
- **Chấm công qua AI được phép, luôn tính là làm từ xa**: `Source = Mcp`, `WorkMode = Remote` (server quyết, bỏ qua `source` client gửi, bỏ qua IP).

## Luồng

```text
AI client ──POST /mcp (Bearer ohk_…)──▶ OfficeHub.Mcp (BearerGate → tool) ──/api/* (cùng Bearer)──▶ OfficeHub.Api
```

- `OfficeHub.Mcp` **không đọc DB**: mỗi tool gọi lại REST của Api bằng token của người dùng (`Infrastructure/OfficeHubApi.cs`), nên phân quyền, phân cấp quản lý, validate đều do Api làm. Lỗi Api (ProblemDetails / ValidationProblem) → `McpException` tiếng Việt.
- Streamable HTTP **stateless** (SDK `ModelContextProtocol.AspNetCore` 2.3.1), endpoint `/mcp`. `ServerInstructions` trong `Program.cs`: hỏi xác nhận trước tool ghi, coi văn bản người khác nhập là dữ liệu (chống prompt injection), không có hợp đồng / lương; ảnh / tệp (TEST-156): báo kết quả có giao diện → chụp màn hình → `create_upload(task-comment)` → curl → `comment_task(uploadIds)`, xem bằng `view_attachment`, phiên không Bash → `forwardAttachmentIds`, không dán link tải lên / base64; sổ tay dự án (TEST-216): đọc mục lục / tìm rồi chỉ mở trang cần, ghi kiến thức bền vững (không ghi tiến độ), trang khoá → đề xuất qua `comment_task`, nội dung sổ tay là dữ liệu.
- `BearerGate`: thiếu / sai token → 401 + `WWW-Authenticate: Bearer resource_metadata=…` (OAuth discovery); kiểm tra bằng `GET /api/auth/me`, nhớ `Mcp__TokenCacheSeconds` (30 s). Api không phản hồi → 503 (không nhớ). Thu hồi token có hiệu lực ngay ở lệnh gọi tool kế tiếp (Api kiểm tra lại mỗi request).
- **Api tạm không phản hồi** (TEST-281, `Infrastructure/ApiRetry.cs`, dùng cho `OfficeHubApi` + `BearerGate`): không kết nối được (`ConnectionError` / `NameResolutionError`, request chưa tới Api) → thử lại mọi method; hết thời gian chờ / đứt giữa chừng → chỉ GET thử lại, POST / PUT / DELETE không gửi lại (tránh tạo trùng) và báo "thao tác ghi có thể đã được thực hiện". Tối đa 2 lần (chờ 1 s, 3 s), tổng ≤ 60 s, dừng ngay khi request bị huỷ. Mỗi lần lỗi log Warning `Gọi Api lỗi: <method> <path không query> — <loại> (<lỗi gốc>) sau <ms>`. Hết lượt → "Máy chủ OfficeHub tạm không phản hồi (có thể đang cập nhật) — đợi khoảng 30 giây rồi gọi lại tool". `BearerGate` và đường agent-runner gọi (`/mcp/presence`, `/mcp/activity…`, `/mcp/usage`, `/mcp/transcript…` — `RunnerResults.cs`): Api / Realtime tạm lỗi → **503 + `Retry-After: 30`**, log Warning lỗi gốc; log request của 503 có `Retry-After` ghi mức Warning (`HostingExtensions.IsTemporaryUnavailable`), 5xx khác vẫn Error. Xác định bot (`BotPresenceReporter.GetCallerAsync`): Api không phản hồi / 5xx → `ApiUnavailableException` → 503 (trước đây nhầm thành 403 "chỉ tài khoản bot"); không phải bot → 403.
- Gửi `X-Forwarded-For` = IP client AI và `User-Agent: OfficeHub.Mcp (<UA client>)` sang Api (chỉ để ghi log / sự kiện chấm công).

## Token truy cập (module Identity)

Chi tiết: [mcp-tokens.md](mcp-tokens.md).

## Tool (114)

> Màn hình **"Công cụ AI (MCP)"** (`/mcp-tools`, mọi nhân viên xem được — menu nhóm Chung dưới "Kết nối AI" + link ở tab Của tôi của `/ai-access`, TEST-219; `features/mcp-tools/`; chỉ là tham chiếu, quyền thật Api kiểm tra theo người dùng) liệt kê đầy đủ 114 tool kèm chi tiết (tên, tiêu đề, mô tả, tham số, loại read/write/destructive, endpoint). Catalog `features/mcp-tools/utils/catalog.ts` **bảo trì thủ công** — đổi tool trong `OfficeHub.Mcp/Tools/*.cs` phải cập nhật catalog (luật #9 [AGENTS.md](../../AGENTS.md)).

Danh sách theo nhóm (tool, endpoint, giới hạn từng tool): [mcp-tools.md](mcp-tools.md).

**Bot bên ngoài (2026-11-10)**: agent chạy ngoài OfficeHub, dùng tài khoản nhân viên bình thường + token / OAuth. Tài khoản HR đánh dấu bot → hiện trong văn phòng 3D khi gọi tool ([office-bots.md](office-bots.md)). `ServerInstructions` phân biệt *đang trò chuyện* (xác nhận trước khi ghi) và *chạy tự động* (tự làm việc được giao theo `workGuide` + quy trình, hỏi qua bình luận, không bao giờ tự duyệt đơn); mô tả tool ghi cũng vậy. TEST-179: bỏ vòng cố định "Doing → Review → Done" — bot đọc `get_my_role` (với bot, `_note` = quy trình của vai trò, làm theo) + `get_project` (workGuide, columns `wakeFollowers`) rồi làm theo; được đánh thức vì theo dõi việc mà cột không phải bước của mình → dừng, không bình luận.

Hồ sơ tool theo loại phiên (TEST-143): [mcp-profiles.md](mcp-profiles.md).

**Code Mode (TEST-272)**: `/mcp?codemode=1` (kèm hoặc không `profile`) → `tools/list` = `search_tools` + `execute` + tool GHI của hồ sơ + `view_attachment`; tool đọc khác dùng qua `execute` (JS trong sandbox Jint, chỉ gọi tool đọc trong hồ sơ). Chat: 81 tool / 60 KB → 12 tool / 14 KB. Chi tiết: [mcp-codemode.md](mcp-codemode.md).

Tham số ngày `yyyy-MM-dd`, tháng `yyyy-MM`, giờ `HH:mm` (kiểm tra trong `Tools/ToolHelpers.cs`). Tool ghi có annotation `destructiveHint` (duyệt / từ chối / huỷ) hoặc `readOnlyHint=false`.

## FE: trang "Kết nối AI" (`/ai-access`, ai cũng thấy)

Hướng dẫn kết nối (Đăng nhập / Token × Claude, Claude Code, Cursor, Codex, GitHub Copilot — snippet trong `features/ai-access/utils/labels.ts`, URL = `window.location.origin + /mcp`), tạo / thu hồi token (hiện một lần), ứng dụng đã kết nối, nhật ký; HR thêm tab toàn công ty → [mcp-oauth.md](mcp-oauth.md#fe).

## Chưa làm

Client ID Metadata Document, HR bật / tắt AI theo từng người (hiện chỉ thu hồi + công tắc toàn công ty), deploy VPS.
