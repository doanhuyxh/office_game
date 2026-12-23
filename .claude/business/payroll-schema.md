# Schema `payroll` (module `Payroll`)

> Phần của [payroll.md](payroll.md).

`PayrollDbContext` (migration `InitialPayroll`). Phần chung: [database.md](../architecture/database.md).

`settings` (`EffectiveFrom` unique, `RulesJson` jsonb-text, `CreatedByName`, `CreatedAt`; `[Audited]` — TEST-314: mọi lần lưu / ghi đè có lịch sử; trùng `EffectiveFrom` chỉ ghi đè khi chưa kỳ `Locked` nào dùng bộ đó, nên kỳ đã chốt luôn tái lập được bộ thông số qua `SettingsId`) — `PayrollMigrator` seed bản mặc định. `profiles` [Audited] (PK `EmployeeId`, `Dependents`, `Insured?`, `TaxCode` ≤20, `Note` ≤500, `UpdatedAt`). `periods` [Audited] (`Month` unique, `Status` Draft/Locked ≤10, `CreatedAt`, `SettingsId`, `ComputedAt`, `LockedAt`, `LockedByName`). `payslips` (`PeriodId`+`EmployeeId` unique, index `EmployeeId`, `ComputedAt`, `DataEncrypted` = JSON phiếu mã hoá AES-GCM — tính lại thì xoá + ghi trong transaction). `adjustments` [Audited] (`Label` ≤200, `AmountEncrypted`, `Taxable`; index (`PeriodId`,`EmployeeId`)). Không FK chéo schema (nhân viên chỉ lưu `EmployeeId`).
