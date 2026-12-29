# Lệnh, biến môi trường, deploy

> Nguồn sự thật: `frontend/package.json`, `backend/*.slnx`, `infra/*.yml`, `.env.example`, `.github/workflows/ci.yml`. Về [AGENTS.md](../../AGENTS.md).

## Công cụ

| Công cụ | Phiên bản | Ghi chú |
| --- | --- | --- |
| .NET SDK | 10.0 (`backend/global.json`: `10.0.201`, rollForward latestFeature) | |
| Bun | 1.x | **Package manager của FE là bun** (`frontend/bun.lock`). Không dùng npm/pnpm |
| Docker | — | Hạ tầng dev và production |

## Chạy dev

```bash
# 1) Hạ tầng phụ (.env trỏ Postgres dev riêng + S3 thật → không cần container postgres/s3)
docker compose --env-file .env -f infra/docker-compose.dev.yml up -d mailpit seq livekit
#    Chạy offline hoàn toàn: bỏ danh sách service (bật cả postgres, s3=RustFS, s3-init) và trỏ .env về localhost

# 2) Back-end (2 terminal, chạy từ backend/)
dotnet run --project src/OfficeHub.Api        # http://localhost:5080  (profile "http")
dotnet run --project src/OfficeHub.Realtime   # http://localhost:5090
dotnet run --project src/OfficeHub.Mcp        # http://localhost:5100/mcp (tuỳ chọn: máy chủ MCP cho trợ lý AI)

# 3) Front-end (từ frontend/)
bun install
bun run dev                                   # http://localhost:5173, proxy /api → 5080, /rt → 5090 (ws), /mcp + /mcp/… (regex, không gồm trang /mcp-tools) + /.well-known/oauth-* → 5100
```

`EnvLoader.Load()` tìm `.env` ngược từ thư mục hiện tại → chạy `dotnet` ở đâu trong repo cũng đọc được `.env` gốc.

## Build / test / kiểm tra

| Việc | Lệnh | Thư mục |
| --- | --- | --- |
| Build BE (như CI) | `dotnet build -warnaserror` | `backend/` |
| Test BE | `dotnet test` (mọi project `tests/*`: Architecture, từng module, Mcp, Realtime) | `backend/` |
| Kiểm comment (luật 11) | `bun scripts/check-comments.ts` — báo comment không có URL ngoài / tên thư viện ngoài / chỉ thị công cụ (`--fix` xoá, `--kept` liệt kê comment còn giữ; thêm thư viện mới → thêm tên vào `EXTERNAL` trong script). Không quét `scripts/dev/`, `Migrations/`, file sinh tự động; CI job `comments` | gốc repo |
| Typecheck FE | `bun run typecheck` (`tsc -b`) | `frontend/` |
| Build FE | `bun run build` (`check-button-loading.ts` → `check-modal-scroll.ts` → `check-fetch-when-open.ts` → `tsc -b` → `vite build` — nút thiếu `loading` [frontend-buttons.md](frontend-buttons.md), vùng cuộn modal, hộp thoại tải dữ liệu khi đóng [architecture-cache.md](architecture-cache.md)) | `frontend/` |
| Sinh type từ OpenAPI | `bun run api:generate` (Orval → `src/types/generated/`, thư mục **chưa tồn tại** tới khi chạy lần đầu; cần Api đang chạy) | `frontend/` |
| Sửa bản đồ văn phòng 3D | sửa `shared/office-map.json` → `bun design/tools/render-plan.ts` (vẽ `design/floor-plan.svg`, ghi `shared/office-map.grid.txt`, kiểm tra; lỗi → exit 1) | gốc repo |
| Tạo lại tài khoản / hợp đồng thử, e2e văn phòng 3D | `TEST_PASSWORD=… [BASE_URL=http://localhost:5173] bun scripts/dev/<seed-org\|seed-contracts\|office-e2e\|voice-e2e>.ts` (xem [progress.md](progress.md)) | gốc repo |
| Icon PWA · nhập model GLB văn phòng 3D | `bun scripts/dev/make-icons.ts` · `bun scripts/dev/import-furniture.ts <kenney.zip\|thư-mục>` (ghi `frontend/public/models/furniture/` + manifest) · nhân vật: `bun scripts/dev/import-characters.ts <dir có men/ women/ .gltf>` (ghi `public/models/characters/` + `shared/avatar-catalog.json`) | gốc repo |
| E2E khác (MCP, OAuth, chat phòng, lương / ký, bot trong 3D: `bot-*-e2e.ts`…) | xem [e2e.md](e2e.md) | gốc repo |
| E2E hai bot trao đổi ảnh (chat + bình luận việc, TEST-155) | `E2E_LOCAL_DB=1 API_URL=… MCP_URL=…/mcp PG_URL=postgres://…@127.0.0.1:…/… ADMIN_LOGIN=… ADMIN_PASSWORD=… bun scripts/dev/agent-image-exchange-e2e.ts` — chỉ DB + S3 tạm, dựng theo đầu file | gốc repo |
| Thêm / cập nhật component shadcn | `bun run ui:add <tên…> [--overwrite]` → vào `src/components/common/` (**không** gọi `bunx shadcn add` trực tiếp) | `frontend/` |

| Lint Markdown (mọi `.md`) | `bunx markdownlint-cli2@0.24.2` · tự sửa: thêm `--fix` (đọc lại diff: `\\|` trong code span ở bảng) · một file: `":<đường-dẫn>"`. Cấu hình `.markdownlint-cli2.jsonc`; hook `.claude/hooks/lint-md.mjs` kiểm file vừa sửa | gốc repo |

FE **không có lint/test runner** (không có ESLint, Vitest). Kiểm tra = `bun run build` (gồm `bun run check:buttons`).

## Migration EF Core

Mỗi module một DbContext/schema. Tool cục bộ `dotnet-ef` (`backend/dotnet-tools.json`). Từ `backend/`:

```bash
dotnet ef migrations add <TenMigration> \
  --project src/Modules/<M>/OfficeHub.Modules.<M> \
  --startup-project src/OfficeHub.Api \
  --context <DbContext> -o Infrastructure/Migrations
```

DbContext hiện có: `OfficeIdentityDbContext`, `OrgDbContext`, `AttendanceDbContext`, `ApprovalDbContext`, `LeaveDbContext`, `NotificationDbContext`, `ContractsDbContext`, `DocumentsDbContext`, `AssetsDbContext`, `ChatDbContext` (… và các module khác). Migration tự chạy khi Api khởi động nếu `Database__MigrateOnStartup=true`. Chi tiết: [database.md](database.md).

## Bộ điều phối agent (`agent-runner/`)

`cd agent-runner && bun install && bun run typecheck && bun test && bun run format:check` · `bun src/cli.ts doctor --config <agents.yaml>` · build `bun run build`. Chi tiết: [business/agent-runner.md](../business/agent-runner.md).

## Biến môi trường

Bảng đầy đủ: [env.md](env.md). S3 (file nghiệp vụ) / SMTP / FCM / IP văn phòng sửa được trên trang Hệ thống → Cấu hình và được ưu tiên hơn `.env`; biến `.env` vẫn là mặc định khi nhóm chưa lưu trong DB ([env.md](env.md#cấu-hình-lưu-trong-db-test-41)). Dev cần `Chat__InternalKey` trong `.env` (Api và Realtime cùng giá trị; `openssl rand -base64 32`). Tuỳ chọn tách theo chiều gọi: `Chat__McpToRealtimeKey`, `Chat__RealtimeToApiKey`, `Chat__McpToApiKey`, `Chat__ApiToRealtimeKey` ([env.md](env.md)).

## Địa chỉ dev

| URL | |
| --- | --- |
| :5173 | Web (SPA) |
| :5080/scalar, :5080/openapi/v1.json | Tài liệu API (chỉ Development, không cần đăng nhập — Orval dùng) |
| `/api/system/docs/` (mọi môi trường, qua FE `/system`) | Tài liệu API cho **admin đã đăng nhập** (cả production) |
| :8025 | Mailpit (email đã gửi) |
| :5341 | Seq (log) |

## Chi tiết

| File | Nội dung |
| --- | --- |
| [commands-deploy.md](commands-deploy.md) | CI / deploy, kiểm tra bản đã deploy (`prod-smoke`) |
