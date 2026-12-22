using System.Text.Json.Serialization;
using OfficeHub.BuildingBlocks.Auditing;

namespace OfficeHub.Modules.Finance.Domain;

[JsonConverter(typeof(JsonStringEnumConverter<TxKind>))]
public enum TxKind { Income = 0, Expense = 1, Transfer = 2 }

[JsonConverter(typeof(JsonStringEnumConverter<TxStatus>))]
public enum TxStatus { Active = 0, Voided = 1 }

[JsonConverter(typeof(JsonStringEnumConverter<AccountKind>))]
public enum AccountKind { Cash = 0, Bank = 1 }

[JsonConverter(typeof(JsonStringEnumConverter<CategoryKind>))]
public enum CategoryKind { Income = 0, Expense = 1 }

[JsonConverter(typeof(JsonStringEnumConverter<ExpenseStatus>))]
public enum ExpenseStatus { Pending = 0, Approved = 1, Rejected = 2, Cancelled = 3, Paid = 4 }

[Audited]
public sealed class BusinessLine
{
    public Guid Id { get; set; } = Guid.CreateVersion7();
    public required string Code { get; set; }
    public required string Name { get; set; }
    public int SortOrder { get; set; }
    public bool IsActive { get; set; } = true;
}

public sealed class MoneyAccount
{
    public Guid Id { get; set; } = Guid.CreateVersion7();
    public required string Name { get; set; }
    public AccountKind Kind { get; set; }
    public string? BankName { get; set; }
    public string? Last4 { get; set; }
    public long OpeningBalance { get; set; }
    public DateOnly OpeningDate { get; set; }
    public bool IsActive { get; set; } = true;
    public int SortOrder { get; set; }
}

[Audited]
public sealed class TxCategory
{
    public Guid Id { get; set; } = Guid.CreateVersion7();
    public required string Name { get; set; }
    public CategoryKind Kind { get; set; }
    public int SortOrder { get; set; }
    public bool IsActive { get; set; } = true;
}

public sealed class LedgerEntry
{
    public Guid Id { get; set; } = Guid.CreateVersion7();
    public TxKind Kind { get; set; }
    public DateOnly Date { get; set; }
    public long Amount { get; set; }
    public Guid AccountId { get; set; }
    public Guid? ToAccountId { get; set; }
    public Guid? CategoryId { get; set; }
    public Guid? BusinessLineId { get; set; }
    public Guid? ProjectId { get; set; }
    public string? Counterparty { get; set; }
    public string? Description { get; set; }
    public string? InvoiceNumber { get; set; }
    public string? SourceType { get; set; }
    public Guid? SourceId { get; set; }
    public TxStatus Status { get; set; }
    public string? VoidReason { get; set; }
    public DateTimeOffset? VoidedAt { get; set; }
    public string? VoidedByName { get; set; }
    public DateTimeOffset CreatedAt { get; set; }
    public Guid CreatedByUserId { get; set; }
    public string CreatedByName { get; set; } = "";
}

public sealed class ExpenseRequest
{
    public Guid Id { get; set; } = Guid.CreateVersion7();
    public long Number { get; set; }
    public Guid RequesterEmployeeId { get; set; }
    public long Amount { get; set; }
    public required string Reason { get; set; }
    public string? Payee { get; set; }
    public Guid? CategoryId { get; set; }
    public Guid? BusinessLineId { get; set; }
    public Guid? ProjectId { get; set; }
    public DateOnly? NeededBy { get; set; }
    public ExpenseStatus Status { get; set; }
    public Guid? ApprovalRequestId { get; set; }
    public string? RejectReason { get; set; }
    public Guid? PaidEntryId { get; set; }
    public DateTimeOffset? PaidAt { get; set; }
    public DateTimeOffset CreatedAt { get; set; }
}

[Audited]
public sealed class FinanceSettings
{
    public int Id { get; set; } = 1;
    public DateOnly? LockedThrough { get; set; }
    public int PayrollPayDay { get; set; } = CashForecastRules.DefaultPayrollPayDay;
    public int PipelineDelayDays { get; set; } = CashForecastRules.DefaultPipelineDelayDays;
}

public sealed class RecurringItem
{
    public Guid Id { get; set; } = Guid.CreateVersion7();
    public required string Name { get; set; }
    public CategoryKind Kind { get; set; }
    public long Amount { get; set; }
    public int DayOfMonth { get; set; }
    public Guid? BusinessLineId { get; set; }
    public bool IsActive { get; set; } = true;
    public string? Note { get; set; }
    public DateTimeOffset CreatedAt { get; set; }
    public DateTimeOffset? UpdatedAt { get; set; }
}

[JsonConverter(typeof(JsonStringEnumConverter<AttachmentOwner>))]
public enum AttachmentOwner { Entry = 0, Expense = 1 }

public sealed class FinanceAttachment
{
    public Guid Id { get; set; } = Guid.CreateVersion7();
    public AttachmentOwner OwnerType { get; set; }
    public Guid OwnerId { get; set; }
    public required string FileKey { get; set; }
    public required string FileName { get; set; }
    public required string ContentType { get; set; }
    public long Size { get; set; }
    public bool Ready { get; set; }
    public DateTimeOffset CreatedAt { get; set; }
    public Guid CreatedByUserId { get; set; }
    public string CreatedByName { get; set; } = "";
    public DateTimeOffset? DeletedAt { get; set; }
    public string? DeletedByName { get; set; }
}
