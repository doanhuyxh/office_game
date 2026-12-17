---
name: add-migration
description: Đổi schema DB của một module OfficeHub (thêm / sửa bảng, cột, index) và sinh migration EF Core đúng quy ước — mỗi module một DbContext / schema, không FK chéo schema, đọc lại file sinh ra, cập nhật database-*.md. Dùng khi sửa entity hoặc OnModelCreating.
argument-hint: "[Module] [TenMigration PascalCase] — vd: Projects TaskAttachments"
---

Yêu cầu: $ARGUMENTS

Tài liệu: [database.md](../../architecture/database.md) (quy ước chung) · lệnh: [commands.md](../../architecture/commands.md#migration-ef-core).

## 1. Thiết kế (đưa người dùng duyệt nếu đổi lớn)

- Chỉ bảng trong **schema của module** (`<M>DbContext.Schema`). Liên kết sang module khác = cột `Guid` (vd `EmployeeId`), **không** FK / JOIN chéo schema; tra dữ liệu module khác qua `*.Contracts`.
- Id `Guid.CreateVersion7()`; tên bảng snake_case qua `ToTable("…")`; tên cột = tên property (PascalCase); enum `HasConversion<string>()` + `HasMaxLength`.
- Thời điểm `DateTimeOffset` (`timestamptz`, ghi UTC); ngày / giờ lịch VN `DateOnly` / `TimeOnly`.
- Chuỗi luôn có `HasMaxLength`; index cho cột lọc / sắp xếp thường dùng; unique có điều kiện xoá mềm → `HasFilter("\"DeletedAt\" IS NULL")`.
- Dữ liệu nhạy cảm → cột `…Encrypted` qua `IFieldEncryptor`; entity HR sửa tay → `[Audited]`.
- `attendance.events` chỉ thêm — không thêm cột cho phép sửa / xoá sự kiện.
- Thêm cột NOT NULL vào bảng có dữ liệu → có `defaultValue` hoặc migration 2 bước (thêm nullable → điền → NOT NULL). Đổi tên cột → `RenameColumn`, không drop + add.

## 2. Sinh migration (từ `backend/`)

Lệnh `dotnet ef migrations add …` ở [commands.md](../../architecture/commands.md#migration-ef-core) (lần đầu `dotnet tool restore`), `--context <M>DbContext`. `DesignTimeFactory` dùng chuỗi kết nối giả → không cần DB. Tên migration mô tả thay đổi (`TaskAttachments`, `AddLeaveCarryOver`), không `Update1`.

## 3. Đọc lại file sinh ra — bắt buộc

- `Up()` chỉ đụng đúng schema module; **không** có `DropTable` / `DropColumn` / `AlterColumn` ngoài ý muốn (dấu hiệu model snapshot lệch).
- `Down()` đảo ngược được.
- Có thêm `ModelSnapshot` thay đổi tương ứng; không sửa tay snapshot.
- Cần dữ liệu khởi tạo / chuyển đổi → `migrationBuilder.Sql(...)` (quote tên cột PascalCase: `"Code"`) hoặc logic idempotent trong `<M>Migrator` (mẫu `OrgMigrator`).
- **Không sửa / xoá migration đã có** (đã chạy trên production). Sai → migration mới sửa lại. Chỉ được `dotnet ef migrations remove` migration vừa tạo, chưa commit.

## 4. Không làm

- Không `dotnet ef database update` / `drop` lên DB dùng chung (`.env` dev đang trỏ DB production). Migration tự chạy khi Api khởi động (`Database__MigrateOnStartup`).
- Cần thử thật → DB Postgres tạm bằng docker theo [e2e/setup.md](../../architecture/e2e/setup.md).

## 5. Cập nhật cùng commit

- Bảng / cột / index / tên migration vào file schema đúng module: [database-identity.md](../../architecture/database-identity.md) · [database-hr.md](../../architecture/database-hr.md) · [database-projects.md](../../architecture/database-projects.md) · [database-finance-news.md](../../architecture/database-finance-news.md) · [database-workflow.md](../../architecture/database-workflow.md) · [database-workflow-audit-docs.md](../../architecture/database-workflow-audit-docs.md) · [database-workflow-assets.md](../../architecture/database-workflow-assets.md). File > 8 KB → tách + thêm dòng mục lục.
- Đổi DTO kéo theo → interface `I*` ở FE; đổi nghiệp vụ → `.claude/business/<module>.md`.

## 6. Kiểm

`/verify` (BE): `dotnet build -warnaserror` + `dotnet test`. Bình luận việc ghi tên migration + bảng / cột đổi để DevOps biết bản deploy có migration.
