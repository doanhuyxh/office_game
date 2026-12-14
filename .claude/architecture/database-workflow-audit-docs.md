# Cơ sở dữ liệu: họp, audit, tài liệu, chat, lương

> Phần của [database-workflow.md](database-workflow.md) — schema `meetings`, `audit`, `documents`, `chat`, `payroll`.

## Schema `meetings` — `MeetingsDbContext` (migration `InitialMeetings`, `AgentMeetings`)

| Bảng | Cột chính | Ràng buộc |
| --- | --- | --- |
| `bookings` | `RoomId` (≤50, id phòng trong `shared/office-map.json`), `Title` ≤200, `StartAt` / `EndAt` (timestamptz UTC), `OrganizerEmployeeId`, `OrganizerUserId`, `OrganizerName`, `Note` ≤1000, `CreatedAt`, `CancelledAt?` | index (`RoomId`, `StartAt`); không trùng giờ kiểm tra bằng code + `pg_advisory_xact_lock` theo phòng ([business/meetings.md](../business/meetings.md)) |
| `attendees` | PK (`BookingId`, `EmployeeId`), `UserId?`, `Name` | FK `bookings` cascade; index `EmployeeId` |
| `agent_sessions` | Phiên họp agent (TEST-74): `RoomId` ≤50, `Topic` ≤300, người mở (`OpenedByEmployeeId` / `UserId` / `Name`), `ChairEmployeeId`, `Status` (string `Active` / `Ended`), `EndReason?` (string), `EndedByName?`, `TurnsUsed`, `MaxTurns` / `MaxMinutes` (chụp lúc mở), `StartedAt`, `EndedAt?`; lượt nói (TEST-75, migration `AgentMeetingTurns`): `CurrentSpeakerEmployeeId?`, `TurnStartedAt?`, `QueuedSpeakerIds` uuid[] (mặc định `{}`) | unique một phần `ux_agent_sessions_room_active` (`RoomId`) WHERE `"Status" = 'Active'`; index (`Status`, `StartedAt`) ([business/meetings-agents.md](../business/meetings-agents.md)) |
| `agent_session_bots` | PK (`MeetingId`, `EmployeeId`), `UserId`, `Name` (chụp lúc mở) | FK `agent_sessions` cascade; index `UserId` |
| `agent_settings` | Một dòng (`Id` = 1) [Audited]: `MaxTurns`, `MaxMinutes`, `UpdatedAt`, `UpdatedByName`; chưa có dòng = mặc định 30 / 30 | — |

Reporting **không có schema** (chỉ đọc qua `*.Contracts`).

## Schema `audit` — `AuditDbContext` (migration `InitialAudit`, `ChangeLog`, `AiRequestSummary`, `AiAlerts`, `AiUsage`, `AgentTranscripts`, `AiAlertSettings`, `AiRequestUserAgent`)

| Bảng | Cột chính | Ghi chú |
| --- | --- | --- |
| `ai_requests` | request bằng token AI | index (`UserId`,`OccurredAt`), `OccurredAt`; tự xoá > 180 ngày ([business/mcp-oauth.md](../business/mcp-oauth.md)); `RequestSummary` (jsonb, nội dung lệnh ghi đã che) đặt null sau 7 ngày ([business/ai-monitoring.md](../business/ai-monitoring.md)); `UserAgent?` ≤ 300 ([business/ai-device.md](../business/ai-device.md)) |
| `ai_alerts` | `CreatedAt`, `UserId`, `Rule`, `WindowStart`, `WindowEnd`, `Count`, `Total` | index `CreatedAt`, (`UserId`,`Rule`,`CreatedAt`); xoá > 180 ngày ([business/ai-monitoring.md](../business/ai-monitoring.md)) |
| `ai_alert_settings` (TEST-232) | một dòng `Id` = 1: `BlockedThreshold`, `ErrorsThreshold`, `ErrorsPercent`, `BurstWritesThreshold`, `ChatSpamThreshold`, `WindowMinutes`, `CooldownMinutes`, `UpdatedAt`, `UpdatedByName` (≤ 200) | `[Audited]`; chưa có dòng = mặc định 10 / 20 / 50 % / 60 / 20 / 15 / 60; `DELETE` API xoá dòng = khôi phục mặc định ([business/ai-monitoring.md](../business/ai-monitoring.md#b1-ngưỡng-cảnh-báo-chỉnh-trên-web-auditai_alert_settings-test-232)) |
| `ai_usage_sessions` (TEST-134) | `UserId` (bot), `SourceId` (≤ 100, runner đặt), `Kind`, `TaskId?`, `ProjectId?`, `TaskCode?`, `Executor`, `Status`, `StartedAt`, `FinishedAt`, `Turns?`, `CostUsd numeric(12,6)?`, `ReceivedAt` | **unique (`UserId`,`SourceId`)** (gửi lại = cập nhật), index (`UserId`,`FinishedAt`), (`FinishedAt`); chỉ thêm / cập nhật, không xoá ([business/ai-usage.md](../business/ai-usage.md)) |
| `ai_usage_models` (TEST-134) | `SessionId` (FK cascade trong schema), `Model` (≤ 100, `"không rõ"` khi runner không báo), `InputTokens?`, `OutputTokens?`, `CacheReadTokens?`, `CacheWriteTokens?` (bigint), `CostUsd?` | unique (`SessionId`,`Model`) |
| `agent_transcripts` (TEST-144) | `UserId` (bot), `Key` (≤ 200, khoá job runner), `Kind`, `SessionId`, `Cwd?`, `Branch?`, `SummaryEncrypted?` (`v2:` như lương), `Sha256`, `SizeBytes`, `StorageKey` (S3, nội dung mã hoá), `CreatedAt`, `UpdatedAt`, `ExpiresAt` (+90 ngày) | **unique (`UserId`,`Key`)** (gửi lại = thay), index `UpdatedAt`, `ExpiresAt`; job xoá bản hết hạn ([business/agent-transcripts.md](../business/agent-transcripts.md)) |
| `changes` | `OccurredAt`, `Source` (web/ai/system), `UserId?`, `UserName`, `Module` (schema), `Entity`, `EntityId`, `EntityLabel`, `Action`, `ChangesJson` (jsonb `[{field, old, new, masked}]`) | index `OccurredAt`, (`Entity`,`EntityId`,`OccurredAt`), (`UserId`,`OccurredAt`); không tự xoá ([business/audit.md](../business/audit.md)) |

`attendance.reminders` (migration `Reminders`): `EmployeeId`, `WorkDate`, `Kind` (Checkout / MissingCheckout), `SentAt`; unique (`EmployeeId`,`WorkDate`,`Kind`) — chống nhắc lặp.

## Schema `documents` — `DocumentsDbContext` (migration `InitialDocuments`)

Chi tiết: [business/documents.md](../business/documents.md). Enum lưu chuỗi; JSON trả chuỗi (`JsonStringEnumConverter` gắn trên enum của module). `projects` [Audited] (`Code` ≤30 unique lọc chưa xoá, `Name` ≤200, `Status` Active/Closed, `DepartmentId?`, xoá mềm `DeletedAt` + query filter). `project_members` (PK `ProjectId`+`EmployeeId`, `Role` Member/Manager, cascade). `folders` (`SpaceKind`, `SpaceId?` — null = kho công ty, `ParentId` FK Restrict, `Name` ≤200; unique (`SpaceKind`,`SpaceId`,`ParentId`,`Name`) **NULLS NOT DISTINCT**). `doc_types` [Audited] (`Code` ≤10 unique, `RetentionYears?`, `IsActive`; `DocumentsMigrator` seed 10 loại khi trống). `assets` [Audited] (`Code` unique, `Title` ≤300, `Tags` text[], `SpaceKind`/`SpaceId`/`FolderId` (FK Restrict), `DocTypeId` (FK Restrict), `Kind`, `Classification`, `Status`, `CurrentVersion`, `TotalSize`, `Custodian*`, `CreatedBy*`, `DocumentNumber`, `PublishedAt`, `ApprovalRequestId`, `SubmittedByEmployeeId` (migration `AssetSubmittedBy`), `AutoPublished` bool (ban hành tự động khi tắt duyệt — migration `DocumentSettingsAutoPublish`), `RetentionUntil` date, `RetentionNotifiedAt`, `Destroyed*`, `DeletedAt` = thùng rác). `asset_versions` (unique `AssetId`+`Number`, `FileKey?` — null khi đã huỷ, cascade). `access_logs` (chỉ thêm; index `AssetId`+`At`). `upload_tickets` (vé tải lên, xoá khi dùng / quá 24 giờ). `settings` [Audited] (một dòng `Id = 1`, `RequirePublishApproval`, `UpdatedAt`, `UpdatedByName` — TEST-111, [documents-publish.md](../business/documents-publish.md)). `sequences` (PK `Scope`: `asset:{năm}`, `pub:{loại}:{kho}:{năm}`; tăng bằng `INSERT … ON CONFLICT … RETURNING`).

## Schema `chat` — `ChatDbContext` (migration `InitialChat` … `ChatClearHistory`)

Bảng `conversations`, `room_members`, `messages` (`Seq` identity), `attachments`, `read_states`, `upload_tickets`: [business/chat.md](../business/chat.md#schema-chat). Enum `ConversationType` trả chuỗi (`JsonStringEnumConverter`).

## Schema `payroll` — `PayrollDbContext` (migration `InitialPayroll`)

Bảng `settings`, `profiles`, `periods`, `payslips` (phiếu mã hoá), `adjustments`: [business/payroll.md](../business/payroll.md#schema-payroll).
