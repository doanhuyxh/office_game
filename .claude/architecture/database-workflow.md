# Cơ sở dữ liệu — đơn, duyệt, nghỉ phép, thông báo, hợp đồng, phòng họp

> Phần chung (quy ước, seed, viết migration): [database.md](database.md). Nguồn sự thật là code: `*DbContext.cs` + `Infrastructure/Migrations/`. Về [AGENTS.md](../../AGENTS.md).

## Schema `approval` — `ApprovalDbContext` (migration `InitialApproval`, `ApprovalDelegation`)

| Bảng | Field chính | Ràng buộc / index |
| --- | --- | --- |
| `requests` | `Type`, `SubjectId`, `RequesterEmployeeId`, `Title`, `Summary`, `Status`, `CreatedAt`, `DecidedAt` (`Type` ≤50, `Title` ≤200, `Summary` ≤1000) | unique (`Type`,`SubjectId`); index (`RequesterEmployeeId`,`Status`) |
| `steps` | `RequestId`, `Order`, `Kind` (`Manager`/`Hr`/`Finance` — Finance = quyền Duyệt chi, [business/approval.md](../business/approval.md)), `ApproverEmployeeId`, `Status` (`Waiting`/`Pending`/`Approved`/`Rejected`), `DecidedAt`, `DecidedByUserId`, `DecidedByName`, `Comment` (≤1000, `ApprovalRules.CommentMaxLength`), `OnBehalfOfEmployeeId?`/`OnBehalfOfName?` (duyệt thay) | FK cascade; unique (`RequestId`,`Order`); index (`Status`,`Kind`,`ApproverEmployeeId`) |
| `delegations` | `DelegatorEmployeeId`, `DelegateEmployeeId`, `FromDate`/`ToDate` (date, cả hai đầu), `Note` ≤500, `CreatedAt/ByUserId/ByName`, `RevokedAt/ByUserId/ByName` (thu hồi, không xoá) | index (`DelegatorEmployeeId`,`ToDate`), (`DelegateEmployeeId`,`ToDate`); chống trùng bằng code + advisory lock ([business/approval-delegation.md](../business/approval-delegation.md)) |

## Schema `leave` — `LeaveDbContext` (migration `InitialLeave`)

| Bảng | Field chính | Ràng buộc / index |
| --- | --- | --- |
| `types` [Audited] | `Code` (unique, ≤30), `Name` (≤100), `IsPaid`, `UsesAnnualBalance`, `SortOrder`, `IsActive` | seed 4 loại |
| `requests` | `EmployeeId`, `LeaveTypeId`, `StartDate`, `EndDate`, `Period`, `Days` numeric(6,2), `Reason`, `Status`, `ApprovalRequestId`, `RejectReason`, `CreatedAt`, `DecidedAt` | FK type (Restrict); index (`EmployeeId`,`StartDate`), (`Status`,`StartDate`,`EndDate`); chống trùng ngày bằng code (không EXCLUDE). `Period` / `Status` lưu chuỗi ≤20, `Reason` ≤500, `RejectReason` ≤1000 |
| `adjustments` [Audited] | `EmployeeId`, `Days` (±), `Reason` (≤500), `CreatedAt`, `CreatedByName` | chỉ thêm |

Quỹ phép **không lưu**: tính khi đọc ([business/leave.md](../business/leave.md)).

## Schema `notifications` — `NotificationDbContext` (migration `InitialNotification`)

| Bảng | Field chính | Ràng buộc / index |
| --- | --- | --- |
| `notifications` | `UserId` (tài khoản nhận, `identity.users.Id`), `Category` (≤50), `Title` (≤300), `Body` (≤2000), `TargetType` (≤40, not null), `TargetId`, `TargetParams` (jsonb) — TEST-237; cột `Link` đã xoá (TEST-238, migration `NotificationDropLink`) [notifications-target.md](../business/notifications-target.md), `CreatedAt`, `ReadAt`; hàng đợi email: `EmailTo`, `EmailToName`, `EmailStatus` (`None`/`Pending`/`Sent`/`Failed`/`Skipped`), `EmailAttempts`, `EmailNextAttemptAt`, `EmailSentAt`, `EmailError` (≤1000) | index (`UserId`,`CreatedAt`); index (`TargetType`,`TargetId`); index `EmailNextAttemptAt` lọc `"EmailStatus" = 'Pending'` |

`preferences` (migration `AddNotificationPreferences`): PK `UserId`, `EmailEnabled`, `UpdatedAt` — tuỳ chọn tắt email thông báo; không có dòng = nhận email.

`webhooks` + `webhook_deliveries` (migration `Webhooks`, 2026-11-11): PK `UserId`, `Url`, `SecretEncrypted`, `Enabled`, `ConsecutiveFailures`, `Last*`; hàng đợi `Event`, `DataJson` (jsonb), `Status` (`Pending`/`Sent`/`Failed`), `Attempts`, `NextAttemptAt` (index lọc Pending), (`UserId`,`CreatedAt`) — [business/agent-team.md](../business/agent-team.md).

Một dòng cho mỗi người nhận. Chỉ module Notification ghi; `EmailDispatcher` cập nhật cột `Email*`. Chưa có job xoá thông báo cũ ([business/notifications.md](../business/notifications.md)).

## Schema `contracts` — `ContractsDbContext` (migration `InitialContracts`, `ContractTemplates`, `SignRequests`, `ProbationReminders`)

| Bảng | Field chính | Ràng buộc / index |
| --- | --- | --- |
| `contracts` | `EmployeeId`, `Number` (≤50), `Type` (`Indefinite`/`Fixed`/`Probation`), `SignedDate`, `StartDate`, `EndDate` (null = vô thời hạn), `JobTitle`, `SalaryEncrypted` / `AllowanceEncrypted` (≤200, `v2:{keyId}:…` AES-GCM), `Note`, `TerminatedOn`, `TerminationReason`, `FileKey`/`FileName`/`FileContentType`/`FileSize` (owned `StoredFile`), `Reminded30At`, `Reminded7At`, `Reminded3At`, `OverdueRemindedAt` (nhắc thử việc, [business/contracts-reminders.md](../business/contracts-reminders.md)), `CreatedAt`, `UpdatedAt`, `DeletedAt` | `Number` unique lọc `DeletedAt IS NULL`; index (`EmployeeId`,`StartDate`); index `EndDate` lọc chưa xoá + chưa chấm dứt; query filter xoá mềm |
| `amendments` | `ContractId`, `Number`, `EffectiveDate`, `Content` (≤2000), `SalaryEncrypted`, `AllowanceEncrypted`, `File*` | FK cascade; index (`ContractId`,`EffectiveDate`) |

`templates` (mẫu Word): `Name` ≤200, `ContractType?` (string), `Fields text[]`, file owned `StoredFile` (S3 `contract-templates/{id}.docx`), `CreatedAt`, `CreatedByName`; xoá cứng + xoá file S3.

`sign_requests` [Audited] (ký điện tử, [business/contracts-esign.md](../business/contracts-esign.md)): `ContractId`, `EmployeeId`, `SignerUserId`, `OriginalFileKey` + `OriginalSha256`, `Status` (string ≤10), `ExpiresAt`, `OtpHash` (SHA-256, không lưu OTP), `OtpSentAt/ExpiresAt/Attempts/Sends`, `SignedAt`, `SignerIp`, `SignerUserAgent` ≤512, `SignedFileKey` + `SignedSha256`, `SignatureImageKey`; index `ContractId`, (`SignerUserId`,`Status`).

Trạng thái hợp đồng tính lúc đọc. Không trùng thời gian / số phụ lục kiểm tra bằng code ([business/contracts.md](../business/contracts.md)). Cột `…Encrypted` dạng `v2:{keyId}:…` (đọc được `v1:`): đổi khoá → khoá cũ vào `Encryption__PreviousKeys` cho tới khi `FieldReEncryptionJob` mã hoá lại xong ([ops.md](ops.md#xoay-khoá-mã-hoá-trường)).

## Chi tiết

| File | Nội dung |
| --- | --- |
| [database-workflow-audit-docs.md](database-workflow-audit-docs.md) | Schema `meetings`, `audit`, `documents`, `chat`, `payroll` |
| [database-workflow-assets.md](database-workflow-assets.md) | Schema `assets` (tài sản, mạng xã hội) |
