---
paths:
  - "backend/**"
---

# Luật back-end (ASP.NET Core .NET 10, EF Core + PostgreSQL, modular monolith)

Chi tiết: [.claude/architecture/conventions.md](../architecture/conventions.md) (mẫu chuẩn: module `Organization`) · DB / migration: [.claude/architecture/database.md](../architecture/database.md) · lệnh: [.claude/architecture/commands.md](../architecture/commands.md).

## Lệnh

- `cd backend && dotnet build -warnaserror && dotnet test` — bắt buộc pass trước khi báo xong (không để warning).
- Một project test: `dotnet test tests/OfficeHub.Modules.<X>.Tests`.

## Viết code theo mẫu có sẵn

- Minimal APIs (`Features/<Nhóm>/<Nhóm>Endpoints.cs`, `TypedResults` + `Results<…>`), DTO `public sealed record` cạnh endpoint, map tay. Không MediatR / AutoMapper / FluentValidation.
- Quy tắc nghiệp vụ thuần ở `Domain/` + test hàm thuần trong `tests/OfficeHub.Modules.<X>.Tests`; endpoint chỉ điều phối.
- Module khác chỉ qua `OfficeHub.Modules.<X>.Contracts`; không JOIN / FK chéo schema; lọc theo tên nhân viên → `IEmployeeDirectory` rồi `ids.Contains(...)`.
- Phân quyền: `.RequireAuthorization()` + `AuthPolicies.Hr` / `AuthPolicies.Manager`; manager chỉ bản thân + cấp dưới (`GetSubordinateIdsAsync`).
- Validation: `Validation` (key camelCase, tiếng Việt) → `ValidationProblem`; lỗi nghiệp vụ `Problems.Conflict / NotFound` (ProblemDetails, `detail` tiếng Việt).
- Thời gian: chỉ `TimeProvider`; lưu `DateTimeOffset` UTC; API trả `…Z`, nhận thiếu múi giờ → 400. Cấm `DateTime.Now/UtcNow/Today`.
- Danh sách: `?page=&pageSize=` → `PagedResult<T>` qua `ToPagedAsync`; không có `page` → mảng như cũ.
- Tìm `ILIKE`: `Like.Contains(term)`, không ghép `%term%`.
- Entity HR sửa tay → `[Audited]`; dữ liệu nhạy cảm → `IFieldEncryptor` (cột `…Encrypted`).
- Cấu hình mới: Settings có `ErrorMessage = "Thiếu X__Y trong .env"` + `.env.example` + `commands.md`. Không đọc / sửa `.env` khi chưa được yêu cầu.
- `attendance.events` chỉ thêm; đổi cách tính công → sửa cả `tests/OfficeHub.Modules.Attendance.Tests`.
- Thêm / xoá sự kiện thông báo → sửa `NotificationCatalog` cùng commit.
- Thêm / sửa endpoint → cập nhật trang "API OfficeHub" trong Sổ tay `TEST` ([.claude/architecture/docs-rules.md](../architecture/docs-rules.md)).

## Test kiến trúc (`tests/OfficeHub.Architecture.Tests`) fail nếu

- tham chiếu chéo module (ModuleBoundaryTests) · dùng `DateTime.Now` (TimeSourceTests) · danh mục thông báo lệch (NotificationCatalogTests).

Sửa code cho đúng luật — không sửa / skip các test này trừ khi người dùng yêu cầu rõ.

## Migration

- Migration mới cho mỗi thay đổi schema; không sửa migration đã có. Đọc file vừa sinh: đúng schema module, không `DropColumn` / `DropTable` ngoài ý muốn.
- Không tự chạy `dotnet ef database update / drop` trên DB dùng chung.
- **Comment (luật 11)**: không viết comment (kể cả `///` XML doc). Chỉ giữ một dòng nêu bẫy / ràng buộc không hiển nhiên của thư viện, nền tảng ngoài (ghi rõ tên) hoặc URL tham chiếu ngoài. Lý do nghiệp vụ → `.claude/business/`, bẫy đã gặp → `pitfalls.md`, lý do thay đổi → commit. `bun scripts/check-comments.ts` phải pass.
