# Cơ sở dữ liệu: identity, org, attendance

> Phần của [database.md](database.md) — schema `identity`, `org`, `attendance`.

## Schema `identity` — `OfficeIdentityDbContext` (migration `InitialIdentity`, `AccessTokens`, `OAuth`, `UserAvatars`, `UserIsBot`, `AttemptCounters`, `PasswordResetRequests`, `UserTelegramBot`, `DropUserTelegramBot`, `OAuthGrantDevice`)

`UserTelegramBot` (TEST-42) thêm `users.TelegramBot`; `DropUserTelegramBot` (TEST-48) xoá cột + index `ux_users_telegram_bot` (agent nhận việc theo `employee_code`) — [business/notifications-telegram.md](../business/notifications-telegram.md).

Bảng ASP.NET Identity đổi tên: `users`, `roles`, `user_roles`, `user_claims`, `user_logins`, `user_tokens`, `role_claims`. 2FA dùng sẵn `users.TwoFactorEnabled` + `user_tokens` (`[AspNetUserStore]` / `AuthenticatorKey`, `RecoveryCodes`) — không thêm bảng ([business/auth-2fa.md](../business/auth-2fa.md)).

`access_tokens` (token AI, [business/mcp.md](../business/mcp.md)): `UserId` (FK `users`, cascade, `ix_access_tokens_user`), `Name` ≤100, `TokenHash` SHA-256 hex (unique `ux_access_tokens_hash`), `Prefix` ≤20, `CreatedAt`, `ExpiresAt`, `LastUsedAt?`, `RevokedAt?` (thu hồi = đặt giá trị, không xoá dòng), `GrantId?` (FK `oauth_grants`, cascade — access token OAuth 1 giờ, xoá khi hết hạn lúc refresh).

OAuth: `oauth_clients`, `oauth_codes`, `oauth_grants` (FK `users`/client, cascade; secret chỉ SHA-256) — [mcp-oauth.md](../business/mcp-oauth.md); IP + UA thiết bị: [ai-device.md](../business/ai-device.md).

`users` (`AppUser : IdentityUser<Guid>`) thêm: `FullName` (≤200), `MustChangePassword`, `IsActive` (default true), `CreatedAt`, `LastLoginAt`, `IsBot` (default false — tài khoản bot, HR đặt; [business/office-bots.md](../business/office-bots.md)).

`attempt_counters` (TEST-27): `Key` (PK, ≤300 — `s|{userId}|{ip}`, `a|{userId}`, `forgot|{email}`), `Count`, `Until` (index `ix_attempt_counters_until`). Bộ đếm cửa sổ cố định cho `LoginThrottle` + hạn mức email quên mật khẩu; tăng bằng `INSERT … ON CONFLICT DO UPDATE … RETURNING`, dòng hết hạn dọn dần (~0,5 % lần ghi).

`password_reset_requests` (TEST-28): `Id`, `UserId` (FK `users`, cascade), `CreatedAt`, `Attempts`, `NextAttemptAt` (null = xong / bỏ; index), `SentAt`, `Error` (≤500). Hàng đợi email quên mật khẩu — **không lưu token** (tạo lúc gửi). Dòng xong > 1 ngày bị xoá.
`user_avatars`: `UserId` PK (FK `users`, cascade), `Look` jsonb, `UpdatedAt` — nhân vật 3D, không dòng = mặc định ([business/office-avatar.md](../business/office-avatar.md)).

- `UserName` duy nhất (`UserNameIndex`). Email **không bắt buộc**; nếu có thì duy nhất: index `ux_users_email` trên `NormalizedEmail` lọc `IS NOT NULL` (`User.RequireUniqueEmail = false`).
- `PasswordHash` null = tài khoản được mời, chưa đặt mật khẩu (`InvitePending`).
- Vai trò seed: `admin`, `hr`, `manager`, `employee`.

## Schema `org` — `OrgDbContext` (migration `InitialOrganization` … `PositionPostNewsViaAi` — danh sách: thư mục `Infrastructure/Migrations`)

Mọi entity kế thừa `Entity` (`Id`, `CreatedAt`, `UpdatedAt`, `DeletedAt`). `SaveChangesAsync` tự điền `CreatedAt/UpdatedAt`. **Xoá mềm** (`DeletedAt`) + `HasQueryFilter(x => x.DeletedAt == null)` cho cả 3 bảng.

| Bảng | Field chính | Ràng buộc / index |
| --- | --- | --- |
| `departments` | `Name` (≤150), `Code` (≤30), `ParentId`, `HeadEmployeeId`, `MapZone` (≤50, id zone trong `shared/office-map.json`), `SortOrder`, `Description` (≤2000), `Guide` (≤40000 — `OrgGuide`, migration `WidenOrgGuides`), `GuideUpdatedAt`, `GuideUpdatedByName` (migration `OrgGuides`) | `Name` unique (lọc `DeletedAt IS NULL`); FK `ParentId` → departments (Restrict). `HeadEmployeeId` **không có FK** |
| `positions` | `Name` (≤150), `Level` (cấp bậc, 1 = cao nhất; 0 = dữ liệu cũ chưa chuyển), `SortOrder`, `SelfPublishDocuments` (migration `PositionSelfPublish`), `FinancePermissions` (int bit, mặc định 0; migration `PositionFinancePermissions`), `ManageTaskColumns`, `PostNewsViaAi` (cờ quyền), `Description` (≤2000), `Guide` (≤40000), `GuideUpdatedAt`, `GuideUpdatedByName` | `Name` unique (lọc chưa xoá); index `Level` (migration `PositionLevelJobTitle`) |
| `employees` | `Code` (≤30), `FullName` (≤200), `Email` (≤256, lưu chữ thường), `Phone`, `DateOfBirth`, `DepartmentId`, `PositionId`, `JobTitle` (≤150, chức danh), địa chỉ / liên hệ khẩn cấp / `AvatarKey` / `IdNumberEncrypted` / `IdIssuedOn` / `IdIssuedPlace` / `BankName` / `BankAccountEncrypted` / `BankAccountHolder` (migration `PersonalProfile`, [business/profile.md](../business/profile.md)), `ManagerId`, `Status` (`Probation`/`Active`/`Resigned`), `JoinedAt`, `LeftAt`, `UserId`, `Note` (≤2000) | `Code` unique (lọc chưa xoá); `UserId` unique (lọc NOT NULL); index `DepartmentId`, `ManagerId`, `PositionId`; FK Department/Position/Manager đều Restrict |

`profile_change_requests` (không xoá mềm): `EmployeeId`, `Status`, `DataEncrypted` (≤4000, mã hoá), `Note`, `DecidedAt`, `DecidedByName`, `RejectReason`; index (`EmployeeId`,`Status`) — [business/profile.md](../business/profile.md).

- Nghỉ việc **không xoá** nhân viên: `Status = Resigned` + `LeftAt`. Chưa có API xoá nhân viên.
- `NextCodeAsync` đọc cả bản ghi đã xoá mềm (`IgnoreQueryFilters`) để không tái dùng mã `NV###`.

## Schema `attendance` — `AttendanceDbContext` (migration `InitialAttendance`, `AddCorrections`, `AddOvertime`, `Reminders`)

| Bảng | Field chính | Ràng buộc / index |
| --- | --- | --- |
| `shifts` | `Name` (≤100), `Type` (`Fixed`/`Flexible`), `StartTime`, `EndTime`, `GraceMinutes`, `RequiredMinutes`, `EarliestIn`, `LatestIn`, `BreakStart`, `BreakEnd` (TimeOnly), `CreatedAt`, `DeletedAt` | xoá mềm + query filter |
| `schedules` | `EmployeeId` (null = lịch công ty), `EffectiveFrom`, `DayOfWeek`, `ShiftId` (null = nghỉ), `CreatedAt` | unique (`EmployeeId`,`EffectiveFrom`,`DayOfWeek`) với **NULLS NOT DISTINCT**; FK `ShiftId` → shifts (Restrict) |
| `events` | `EmployeeId`, `OccurredAt` (UTC), `WorkDate` (ngày theo giờ VP), `Type` (`In`/`Out`), `Source` (`Web`/`Office3D`/`Device`/`Manual`/`Mcp`), `WorkMode` (`Onsite`/`Remote`), `Ip` (≤64), `UserAgent` (≤512), `Note`, `IdempotencyKey` (≤100) | index (`EmployeeId`,`WorkDate`), index `WorkDate`, `IdempotencyKey` unique (lọc NOT NULL) |
| `holidays` | `Date`, `Name` (≤150, `Holiday.NameMaxLength`) | `Date` unique |
| `corrections` | `EmployeeId`, `WorkDate`, `Type` (`In`/`Out`), `Time`, `WorkMode`, `Reason` (≤500), `Status` (`Pending`/`Approved`/`Rejected`/`Cancelled`), `ApprovalRequestId`, `RejectReason`, `CreatedAt`, `DecidedAt` | index (`EmployeeId`,`WorkDate`). Duyệt xong sinh sự kiện `IdempotencyKey = "correction:{Id}"` |
| `overtime_requests` (migration `AddOvertime`) | `EmployeeId`, `WorkDate`, `StartTime`, `EndTime` (TimeOnly, cùng ngày), `Minutes`, `Reason` (≤500), `Status` (`Pending`/`Approved`/`Rejected`/`Cancelled`), `ApprovalRequestId`, `RejectReason` (≤1000), `CreatedAt`, `DecidedAt` | index (`EmployeeId`,`WorkDate`). Không lưu loại ngày (tính lúc đọc). Chống trùng giờ bằng code |
| `reminders` (migration `Reminders`) | `EmployeeId`, `WorkDate`, `Kind` (chuỗi ≤20), `SentAt` | unique (`EmployeeId`,`WorkDate`,`Kind`) — nhắc 1 lần / loại / ngày |

Quy tắc ghi:

- `events` **chỉ thêm, không sửa / xoá** (sự kiện thô). Không có bảng bảng công — bảng công tính lại khi đọc ([business/attendance.md](../business/attendance.md)).
- `schedules`: đổi lịch = thêm bộ 7 dòng với `EffectiveFrom` mới; lưu lại cùng `EffectiveFrom` thì `ExecuteDeleteAsync` bộ cũ rồi thêm. Không sửa bộ có hiệu lực trước đó.
- `shifts` xoá mềm (bảng công cũ vẫn tra được tên ca: `AttendanceService` dùng `IgnoreQueryFilters()`).
- `holidays` xoá cứng.
