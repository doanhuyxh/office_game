# Cơ sở dữ liệu: finance, news, settings, audit

> Phần của [database.md](database.md) — schema `finance`, `news`, `settings` và ghi chú `audit` / `meetings`.

## Schema `finance` — `FinanceDbContext` (migration `InitialFinance`, `AddProjectToEntries`, `AddFinanceAttachments`, `AddCashForecast`)

Bảng + index + seed: [business/finance.md](../business/finance.md#schema-finance-financedbcontext-migration-initialfinance). Tiền `bigint` VND; dòng sổ không xoá (huỷ = `Status`). `AddProjectToEntries`: `entries.ProjectId` (index lọc khác null) + `expense_requests.ProjectId`, không FK sang schema `projects`. `AddFinanceAttachments`: `attachments` (chủ = dòng sổ / đề nghị chi, index chủ, xoá mềm) — [business/finance-docs.md](../business/finance-docs.md). `AddCashForecast` (2026-11-23, TEST-221): `settings.PayrollPayDay` (mặc định 10) + `settings.PipelineDelayDays` (mặc định 30); bảng `recurring_items` (`Name` varchar 200 unique `ux_recurring_items_name`, `Kind` Income/Expense, `Amount` bigint, `DayOfMonth` 1–28, `BusinessLineId` FK restrict → `business_lines`, `IsActive`, `Note` varchar 1000, `CreatedAt` / `UpdatedAt`; không xoá) — [business/finance-forecast.md](../business/finance-forecast.md).

## Schema `news` — `NewsDbContext` (migration `InitialNews`)

Bảng tin nội bộ: `posts` (`Seq` identity = con trỏ feed, `ContentHtml` đã lọc + `PlainText`, `Audience`, `PinnedUntil`, `HiddenAt`, xoá mềm, `ReactionCount` / `CommentCount` denormalize), `post_targets` (phạm vi: phòng ban / người), `post_media` (ảnh / video / tệp trên S3 `feed/`), `comments` (trả lời **một cấp**, ảnh tuỳ chọn, xoá mềm), `reactions` (`(TargetType, TargetId, UserId)` — mỗi người một cảm xúc), `mentions`, `feed_states` (badge bài mới), `upload_tickets`. Cột `AuthorUserId` → `identity.users.Id`, `post_targets.TargetId` → `org.departments.Id` / `identity.users.Id` (**không** FK chéo schema). Quy tắc + API: [business/news.md](../business/news.md).

## Schema `settings` — `SettingsDbContext` (migration `InitialSettings`, TEST-41)

`system_settings`: một dòng / nhóm cấu hình (PK `Group` = `s3` / `smtp` / `fcm` / `office_ips` / `telegram` / `two_factor` / `session` / `password` / `company`), `Name`, `ValuesJson` (jsonb, trường thường khoá camelCase), `SecretsEncrypted` (JSON {khoá: giá trị} của trường bí mật, `IFieldEncryptor` — job xoay khoá có khai báo cột), `UpdatedAt`, `UpdatedById`, `UpdatedByName`; `[Audited]` (bí mật chỉ ghi "đã đổi"). **Có dòng = dùng DB, không có = `.env`** (nhóm bảo mật không có `.env` → mặc định trong code, `SettingsGroups.DefaultsOnly`). Đọc qua `RuntimeConfig` (BuildingBlocks, cache 30 giây, lưu / xoá → xoá cache). Module `OfficeHub.Modules.Settings`; API ở [routes.md](routes.md).

## Schema `audit`, `meetings`, …

Xem [database-workflow.md](database-workflow.md).
