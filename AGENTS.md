> ⚠️ **Bản mới, có breaking change**: .NET 10, TypeScript **7** (bỏ `baseUrl`), Vite **8** (Rolldown), Tailwind **4**, React 19. Không chắc thì đọc `frontend/node_modules/<gói>/`; TanStack Router: `frontend/node_modules/@tanstack/react-router/skills/*/SKILL.md`.

# OfficeHub

Văn phòng ảo 3D + quản lý nhân sự nội bộ cho một công ty (giao diện tiếng Việt, múi giờ `Asia/Ho_Chi_Minh`). Back-end ASP.NET Core (.NET 10, PostgreSQL, SignalR), front-end React 19 + Vite + TanStack + Three.js; package manager FE là **bun**.

File này chỉ chứa luật bất biến và con trỏ. Tài liệu thật nằm trong `.claude/architecture/` (kỹ thuật, vận hành) và `.claude/business/` (nghiệp vụ) — **chỉ mở file cần cho task**, không đọc cả thư mục.

| Khi bạn cần… | Đọc |
| --- | --- |
| **Đầu phiên**: quyết định đã chốt, dữ liệu / tài khoản thử · bẫy đã gặp | [.claude/architecture/progress.md](.claude/architecture/progress.md) · [.claude/architecture/pitfalls.md](.claude/architecture/pitfalls.md) |
| Việc còn lại / để sau / chờ chủ dự án | bảng dự án `TEST` trên OfficeHub (không ghi vào file local) |
| Chạy / build / test / e2e / env / vận hành, kiến trúc, route, DB, front-end | mục lục [.claude/architecture/README.md](.claude/architecture/README.md) |
| **Trước khi sửa code** (quy ước chi tiết theo phía — agent chạy qua runner không được nạp tự động, phải tự đọc) | `backend/` → [.claude/rules/backend.md](.claude/rules/backend.md) · `frontend/` → [.claude/rules/frontend.md](.claude/rules/frontend.md) · tool MCP (`OfficeHub.Mcp`, `features/mcp-tools`) → thêm [.claude/rules/mcp.md](.claude/rules/mcp.md) · `agent-runner/` → [.claude/rules/agent-runner.md](.claude/rules/agent-runner.md) |
| Quy trình từng loại việc (bot qua runner `claude` có skill tên `office_game:<tên>`; CLI khác không nạp skill — tự mở file) | `.claude/skills/<new-feature \| new-module \| new-page \| add-migration \| add-env-var \| add-mcp-tool \| add-notification-event>/SKILL.md` |
| Nghiệp vụ theo module (auth, nhân sự, chấm công, dự án, tài chính, MCP, agent-runner, văn phòng 3D…) | mục lục [.claude/business/README.md](.claude/business/README.md) → file mảng `index-*.md` → chỉ mở file của module |

## Luật không được vi phạm

1. **Kiểm tra quyền ở back-end** (`AuthPolicies.Hr` / `AuthPolicies.Manager`); manager chỉ thấy bản thân + cấp dưới (`GetSubordinateIdsAsync`). Guard/menu FE không phải lớp bảo mật.
2. **Ranh giới module**: module BE không tham chiếu project module khác — chỉ `OfficeHub.Modules.<X>.Contracts`; không JOIN / FK chéo schema. `dotnet test` (ModuleBoundaryTests) sẽ fail nếu vi phạm.
3. **Business logic đặt ở back-end** (endpoint/service/`Domain` của module). FE chỉ hiển thị, gọi API qua `services/api-client.ts`.
4. **`attendance.events` chỉ thêm, không sửa/xoá**; bảng công luôn tính từ sự kiện qua `TimesheetCalculator`. Đổi quy tắc tính → sửa cả `tests/OfficeHub.Modules.Attendance.Tests`.
5. **Thời gian do server quyết định** (`TimeProvider` + `Office__TimeZone`); lưu `DateTimeOffset` UTC.
6. **Không commit secret**: cấu hình qua `.env` (gitignore). Thêm biến → Settings có `ErrorMessage = "Thiếu X__Y trong .env"`, cập nhật `.env.example` + `commands.md`.
7. **FE**: ngoài feature chỉ import qua `@/features/<x>` — ngoại lệ: chỉ `routes/router.tsx` được import `@/features/<x>/page`; trang không export qua `index.ts`. Màn hình mới = feature + `page.ts` (export trang) + `page(...)` trong `routes/router.tsx`. Component trong feature: **mỗi component một thư mục kebab-case** `components/<ten-component>/index.tsx` (không file phẳng `components/Ten.tsx`) — chi tiết [.claude/architecture/frontend.md](.claude/architecture/frontend.md). Dùng helper sẵn có trước khi tạo mới. Chỉ dùng bun.
8. **Xong việc phải pass**: `backend/`: `dotnet build -warnaserror` và `dotnet test`; `frontend/`: `bun run build`; đổi `agent-runner/`: `bun run typecheck`, `bun test` và `bun run format:check` (Biome, CI chặn) trong đó — chạy trước khi commit; Biome không chạy được thì `bun install --frozen-lockfile --force`, không bỏ qua. **Agent chạy qua bộ điều phối không được sửa `agent-runner/`** (runner + hook pre-push chặn).
9. **Đổi tool MCP** (`backend/src/OfficeHub.Mcp/Tools/*.cs`) → sửa ngay catalog `frontend/src/features/mcp-tools/utils/catalog.ts` (tên, tiêu đề, mô tả, tham số, loại read/write/destructive, endpoint — màn hình `/mcp-tools`, không tự suy ra từ code) + số tool trong [mcp.md](.claude/business/mcp.md) + bảng nhóm [mcp-tools.md](.claude/business/mcp-tools.md).
10. **Đổi endpoint nhận dữ liệu ngoài phiên đăng nhập** (`AllowAnonymous`, `/internal`, `/rt/internal`, `/mcp/*`, webhook bên thứ ba) → sửa `backend/src/OfficeHub.Api/WebhookCatalog.cs` (màn hình `/webhooks`, `WebhookCatalogTests` fail nếu lệch) + [webhooks.md](.claude/business/webhooks.md).
11. **Không viết comment trong code** (kể cả `///`, JSDoc): trừ bẫy của thư viện / nền tảng ngoài (nêu tên), URL tham chiếu, chỉ thị công cụ; `bun scripts/check-comments.ts` (CI chặn, `--fix` xoá).

## Giữ tài liệu đúng

- `.claude/architecture/` + `.claude/business/` là nguồn sự thật duy nhất cho agent (`docs/ARCHITECTURE_V2.md` là kế hoạch, có phần chưa làm). Tài liệu khác code → tin code, sửa tài liệu trong cùng commit.
- Đổi business rule → file trong `.claude/business/`; đổi schema → `database.md` / `database-workflow.md`; thêm lệnh / script / env → `commands.md`; đổi cấu trúc / luồng dữ liệu → `architecture.md`.
- **Mỗi file tài liệu agent ≤ 8 KB** (hook `.claude/hooks/check-doc-size.mjs` báo khi vượt; file quá cỡ cũ ghi mốc ở `doc-size-baseline.json`, không được to thêm). Vượt → tách theo domain con, thêm dòng vào mục lục (`.claude/architecture/README.md` / file mảng `.claude/business/index-*.md`). AGENTS.md chỉ giữ luật + con trỏ, không thêm mô tả tính năng vào đây.
- **Mọi file `.md` (tạo / sửa) phải pass markdownlint**: `bunx markdownlint-cli2@0.24.2` ở gốc repo (cấu hình `.markdownlint-cli2.jsonc`; chỉ một file: thêm `":<đường-dẫn>"`). `--fix` xong phải đọc lại diff: trong bảng, `|` nằm trong code span viết `\|`, không để `--fix` tách ô.
- Cùng commit với task, ghi kết quả trong bình luận task — cách làm đầy đủ ở [.claude/architecture/docs-rules.md](.claude/architecture/docs-rules.md):
  - **Xong việc có sửa `.claude/architecture/` / `.claude/business/`** (mọi phía, kể cả `agent-runner/`) → **bắt buộc** cập nhật luôn trang tương ứng trong Sổ tay `TEST` (SRS / API), không chỉ tài liệu trong repo; chưa cập nhật sổ tay = chưa xong. Đang trò chuyện → tóm tắt trang sẽ sửa, chờ đồng ý rồi ghi (`.claude/rules/officehub.md`).
  - **Đổi business rule** → cập nhật SRS trong Sổ tay dự án `TEST` (cây "SRS OfficeHub").
  - **Thêm / sửa / xoá endpoint** (`/api/*`, `/rt/*`, `/mcp*`) → cập nhật đặc tả trong Sổ tay `TEST` (cây "API OfficeHub"); đổi allowlist token AI → sửa cả API 11.3 + SRS 11.4.
  - **Thêm / xoá sự kiện thông báo** → sửa `NotificationCatalog` (`dotnet test` NotificationCatalogTests fail nếu lệch).
  - **Xong task** → đối chiếu kế hoạch ở `docs/` (`BUSINESS_PLAN.md`, `ARCHITECTURE_V2.md`), chỉ đổi trạng thái mục; việc còn lại ghi trên bảng `TEST`.
- Người dùng sửa lại một lỗi lặp lại của agent → đề xuất thêm 1 dòng luật vào đây (hoặc vào file `.claude/architecture/` / `.claude/business/` phù hợp).
