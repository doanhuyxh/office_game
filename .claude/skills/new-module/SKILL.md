---
name: new-module
description: Tạo một module nghiệp vụ back-end mới cho OfficeHub (modular monolith) — project `OfficeHub.Modules.<M>`, IModule, DbContext + schema + migrator, Contracts nếu module khác cần, test project, đăng ký vào Api + slnx, tài liệu nghiệp vụ. Dùng khi nghiệp vụ mới không thuộc module nào sẵn có.
argument-hint: "[TenModule PascalCase] [mô tả ngắn] — vd: Training Đào tạo nội bộ"
---

Module: $ARGUMENTS

Mẫu chuẩn: `backend/src/Modules/Organization` (đầy đủ) · `backend/src/Modules/News` (gọn, mới). Quy ước: [conventions.md](../../architecture/conventions.md).

## 0. Chốt trước (hỏi người dùng)

- Có thật cần module mới? Nghiệp vụ gắn chặt với module sẵn có (dùng chung bảng, transaction) → thêm vào module đó (skill `new-feature`).
- Tên: tiếng Anh, PascalCase, **không** kết thúc bằng `Contracts` (vì vậy hợp đồng lao động tên `LaborContracts`). `Name` (tiền tố route `/api/<name>`) chữ thường, không trùng tiền tố có sẵn trong [routes.md](../../architecture/routes.md).
- Schema DB (chữ thường, thường = name), vai trò nào đọc / ghi, module khác nào cần gọi vào.
- Đưa kế hoạch (cây thư mục, bảng, endpoint, quyền) và **chờ duyệt**.

## 1. Project

```text
backend/src/Modules/<M>/
├── OfficeHub.Modules.<M>/
│   ├── Domain/              # entity, enum, quy tắc thuần (test được không cần DB)
│   ├── Features/<Nhóm>/     # <Nhóm>Endpoints.cs: static Map(RouteGroupBuilder) + DTO sealed record
│   ├── Infrastructure/      # <M>DbContext (+ DesignTimeFactory), Migrations/, <M>Migrator, service
│   └── <M>Module.cs         # sealed class : IModule
└── OfficeHub.Modules.<M>.Contracts/   # CHỈ khi module khác cần: interface + record công khai
```

- Sao chép `.csproj` từ module mẫu, đổi tên; chỉ tham chiếu `OfficeHub.BuildingBlocks` và `OfficeHub.Modules.<X>.Contracts` (không project module khác — ModuleBoundaryTests fail).
- Không thêm gói NuGet mới khi chưa hỏi.

## 2. Module + DB

- `<M>Module : IModule` — `Name`, `Register()` (`services.AddModuleDbContext<<M>DbContext>(config, <M>DbContext.Schema)`, service, `AddHostedService<<M>Migrator>()`), `MapEndpoints()` (`api.MapGroup("/<name>").WithTags("<M>").RequireAuthorization()`, nhóm ghi thêm `AuthPolicies.Hr` / `Manager`). Mẫu: `NewsModule.cs`.
- `<M>DbContext`: `public const string Schema = "<schema>"`, `HasDefaultSchema(Schema)`, `DesignTimeFactory` chuỗi kết nối giả.
- `<M>Migrator : IHostedService` gọi `Database.MigrateAsync()` khi `Database:MigrateOnStartup` khác `false` (mẫu `OrgMigrator`); seed idempotent nếu cần.
- Migration đầu `Initial<M>` → theo skill `add-migration`. Lần chạy đầu EF log lỗi `__ef_migrations` trước khi tạo bảng — bình thường.

## 3. Đăng ký

- `backend/src/OfficeHub.Api/OfficeHub.Api.csproj`: `ProjectReference` tới module (+ Contracts nếu có).
- `backend/src/OfficeHub.Api/Program.cs`: thêm `new <M>Module()` vào mảng `modules` (để ý thứ tự nếu migrator phụ thuộc module khác).
- `backend/OfficeHub.slnx`: thêm `<Folder Name="/src/Modules/<M>/">` + project, và project test.
- Contracts được module khác dùng: implement trong module, đăng ký DI trong `Register()`; module dùng chỉ tham chiếu `.Contracts`.
- Mcp / Realtime **không** tham chiếu module — muốn có tool AI thì gọi REST `/api/<name>/*` (skill `add-mcp-tool`).

## 4. Test

- `backend/tests/OfficeHub.Modules.<M>.Tests/` (sao csproj của `OfficeHub.Modules.Settings.Tests`, xunit) — test hàm thuần trong `Domain/`. Thêm vào slnx.
- Architecture.Tests tự quét module mới (ranh giới, `TimeProvider`).

## 5. Phần đi kèm

- Endpoint / màn hình đầu tiên → skill `new-feature`; cấu hình mới → `add-env-var`; thông báo → `add-notification-event`.
- Tài liệu cùng commit:
  - `.claude/business/<module>.md` (nghiệp vụ, quyền, trạng thái) + 1 dòng trong file mảng `index-*.md` phù hợp ([business/README.md](../../business/README.md)).
  - Tiền tố route vào [routes.md](../../architecture/routes.md); schema vào file `database-*.md` phù hợp; tên DbContext vào danh sách ở [commands.md](../../architecture/commands.md#migration-ef-core).
  - Module ảnh hưởng luồng dữ liệu → [architecture-flow.md](../../architecture/architecture-flow.md).
- Sổ tay `TEST`: SRS (nghiệp vụ mới) + API (nhóm endpoint mới) — hỏi người dùng rồi giao subagent `wiki-docs`.

## 6. Kiểm

`/verify`: `dotnet build -warnaserror` + `dotnet test` (gồm ModuleBoundaryTests) + FE nếu có màn hình + kích thước / markdownlint tài liệu.
