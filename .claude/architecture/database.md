# Cơ sở dữ liệu

> Nguồn sự thật là code: `*DbContext.cs` + `Infrastructure/Migrations/` của từng module. Về [AGENTS.md](../../AGENTS.md).

## Tổng quan

- **PostgreSQL** (server dev công ty: 18.x; container dev/prod: `postgres:17-alpine`). EF Core 10 + Npgsql 10.
- **Mỗi module một DbContext, một schema**, bảng lịch sử migration riêng `"<schema>"."__ef_migrations"` (`BuildingBlocks/Persistence/DbContextExtensions.cs` → `AddModuleDbContext<T>(config, schema)`).
- **Không JOIN / FK chéo schema.** Liên kết giữa module chỉ là cột Guid (vd `org.employees.UserId` → `identity.users.Id`, `attendance.events.EmployeeId` → `org.employees.Id`) và tra qua `*.Contracts`.
- **Tên cột PascalCase** (tên property C#), tên bảng snake_case do `ToTable(...)`. `UseSnakeCaseNamingConventionIfAvailable` hiện là no-op. SQL thô phải quote: `select "Code" from org.employees`.
- Enum lưu dạng **chuỗi** (`HasConversion<string>()`).
- Id: `Guid.CreateVersion7()` (UUID v7, sắp theo thời gian).

## Schema `approval`, `leave`, `notifications`

Xem [database-workflow.md](database-workflow.md) (đơn, duyệt, nghỉ phép, thông báo, hợp đồng + mẫu Word, phòng họp). `notifications.telegram_messages` (migration `TelegramMessages`, TEST-42): hàng đợi tin Telegram (`Kind` task_assigned / task_returned / task_mentioned / chat_mention, `ChatId`, `Text` ≤ 4096, `UserId?`, `TaskId?`, `Status` Pending / Sent / Failed, `Attempts`, `NextAttemptAt`, `SentAt`, `ResponseStatus`, `Error` ≤ 500; index lọc `ix_telegram_messages_due`, `ix_telegram_messages_created`; giữ 30 ngày) — [business/notifications-telegram.md](../business/notifications-telegram.md).

## Dữ liệu seed khi khởi động

| Seeder | Điều kiện | Tạo |
| --- | --- | --- |
| `IdentitySeeder` | luôn | 4 vai trò; admin từ `Seed__*` nếu chưa có user vai trò admin (vai trò `admin` + `hr`) |
| `AttendanceSeeder` | bảng `shifts` trống (kể cả bản xoá mềm) | ca "Hành chính" 08:30–17:30 (nghỉ 12:00–13:30, trễ 5′), ca "Linh hoạt 8 tiếng" (480′, vào 07:00–10:00, nghỉ 12:00–13:00), lịch công ty `EffectiveFrom = 2000-01-01`: T2–T6 = Hành chính, T7/CN nghỉ |
| `OrgMigrator`, `ApprovalMigrator`, `NotificationMigrator` | — | chỉ migrate |
| `LeaveSeeder` | `leave.types` trống | 4 loại phép |

Mọi seeder/migrator chỉ chạy migration khi `Database__MigrateOnStartup` khác `false`.

## Viết migration

1. Sửa entity / `OnModelCreating` trong DbContext của module.
2. Từ `backend/`: lệnh `dotnet ef migrations add …` ([commands.md](commands.md#migration-ef-core)). `DesignTimeFactory` trong mỗi DbContext dùng chuỗi kết nối giả → không cần DB khi tạo migration.
3. Module **mới** cần DB: tạo `<M>DbContext` (`HasDefaultSchema`), `DesignTimeFactory`, gọi `services.AddModuleDbContext<…>(config, Schema)` và một hosted service gọi `Database.MigrateAsync()` (mẫu `OrgMigrator`).
4. Lần chạy đầu trên schema mới, EF log `ERR Failed executing DbCommand … __ef_migrations` trước khi tạo bảng — bình thường.

## Không có

Không transaction trải nhiều module (mỗi request gọi `SaveChangesAsync` riêng từng DbContext). Ví dụ cấp tài khoản: Identity tạo user → Organization ghi `UserId`; nếu bước 2 lỗi sẽ còn user mồ côi (cần xác nhận cách xử lý nếu xảy ra). Không audit log. Hàng đợi email thông báo nằm trong bảng `notifications.notifications` (cột `Email*`), không có outbox sự kiện giữa module.

## Chi tiết

| File | Nội dung |
| --- | --- |
| [database-hr.md](database-hr.md) | Schema `identity`, `org`, `attendance` |
| [database-projects.md](database-projects.md) | Schema `projects`, `sales` |
| [database-finance-news.md](database-finance-news.md) | Schema `finance`, `news`, `settings`, ghi chú `audit` / `meetings` |
