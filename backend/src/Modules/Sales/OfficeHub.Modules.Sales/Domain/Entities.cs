using System.Text.Json.Serialization;
using OfficeHub.BuildingBlocks.Auditing;

namespace OfficeHub.Modules.Sales.Domain;

[JsonConverter(typeof(JsonStringEnumConverter<CustomerKind>))]
public enum CustomerKind { Company = 0, Individual = 1 }

[JsonConverter(typeof(JsonStringEnumConverter<ActivityKind>))]
public enum ActivityKind { Call = 0, Meeting = 1, Email = 2, Message = 3, Note = 4 }

[JsonConverter(typeof(JsonStringEnumConverter<OpportunityStage>))]
public enum OpportunityStage { Lead = 0, Contacted = 1, Quoted = 2, Negotiating = 3, Won = 4, Lost = 5 }

[JsonConverter(typeof(JsonStringEnumConverter<BillingKind>))]
public enum BillingKind { Milestone = 0, Monthly = 1, OneTime = 2 }

[JsonConverter(typeof(JsonStringEnumConverter<ContractStatus>))]
public enum ContractStatus { Active = 0, Completed = 1, Cancelled = 2 }

[JsonConverter(typeof(JsonStringEnumConverter<InstallmentState>))]
public enum InstallmentState { Upcoming = 0, DueSoon = 1, Overdue = 2, Partial = 3, Paid = 4, Cancelled = 5 }

[Audited]
public sealed class Customer
{
    public Guid Id { get; set; } = Guid.CreateVersion7();
    public long Number { get; set; }
    public required string Name { get; set; }
    public CustomerKind Kind { get; set; }
    public string? TaxCode { get; set; }
    public string? Address { get; set; }
    public string? Phone { get; set; }
    public string? Email { get; set; }
    public string? Source { get; set; }
    public string? Attribution { get; set; }
    public bool PossibleDuplicate { get; set; }
    public string? DuplicateReason { get; set; }
    public Guid? MergedIntoId { get; set; }
    public DateTimeOffset? MergedAt { get; set; }
    public string? Note { get; set; }
    public Guid OwnerEmployeeId { get; set; }
    public bool IsActive { get; set; } = true;
    public DateTimeOffset CreatedAt { get; set; }
    public List<Contact> Contacts { get; set; } = [];
}

public sealed class Contact
{
    public Guid Id { get; set; } = Guid.CreateVersion7();
    public Guid CustomerId { get; set; }
    public required string Name { get; set; }
    public string? Title { get; set; }
    public string? Phone { get; set; }
    public string? Email { get; set; }
    public bool IsPrimary { get; set; }
}

public sealed class CustomerTouch
{
    public Guid Id { get; set; } = Guid.CreateVersion7();
    public Guid CustomerId { get; set; }
    public DateTimeOffset At { get; set; }
    public DateTimeOffset LastAt { get; set; }
    public int Count { get; set; } = 1;
    public required string Attribution { get; set; }
    public Guid? CreatedByEmployeeId { get; set; }
    public string CreatedByName { get; set; } = "";
    public string? Note { get; set; }
}

public sealed class Activity
{
    public Guid Id { get; set; } = Guid.CreateVersion7();
    public Guid CustomerId { get; set; }
    public Guid? OpportunityId { get; set; }
    public ActivityKind Kind { get; set; }
    public DateTimeOffset At { get; set; }
    public required string Content { get; set; }
    public string? NextAction { get; set; }
    public DateOnly? NextActionOn { get; set; }
    public DateTimeOffset? NextActionRemindedAt { get; set; }
    public Guid CreatedByEmployeeId { get; set; }
    public string CreatedByName { get; set; } = "";
}

public sealed class Opportunity
{
    public Guid Id { get; set; } = Guid.CreateVersion7();
    public Guid CustomerId { get; set; }
    public required string Title { get; set; }
    public Guid? BusinessLineId { get; set; }
    public OpportunityStage Stage { get; set; }
    public long Value { get; set; }
    public int Probability { get; set; }
    public DateOnly? ExpectedCloseOn { get; set; }
    public string? LostReason { get; set; }
    public Guid OwnerEmployeeId { get; set; }
    public DateTimeOffset CreatedAt { get; set; }
    public DateTimeOffset? ClosedAt { get; set; }
}

public sealed class SalesContract
{
    public Guid Id { get; set; } = Guid.CreateVersion7();
    public required string Code { get; set; }
    public Guid CustomerId { get; set; }
    public Guid? OpportunityId { get; set; }
    public Guid? BusinessLineId { get; set; }
    public required string Title { get; set; }
    public long ValueBeforeTax { get; set; }
    public int VatRate { get; set; }
    public long TotalValue { get; set; }
    public DateOnly SignedOn { get; set; }
    public DateOnly? EndOn { get; set; }
    public BillingKind Billing { get; set; }
    public ContractStatus Status { get; set; }
    public string? Note { get; set; }
    public Guid OwnerEmployeeId { get; set; }
    public DateTimeOffset CreatedAt { get; set; }
    public List<Installment> Installments { get; set; } = [];
    public List<ContractAppendix> Appendices { get; set; } = [];
}

public sealed class ContractAppendix
{
    public Guid Id { get; set; } = Guid.CreateVersion7();
    public Guid ContractId { get; set; }
    public required string Code { get; set; }
    public required string Title { get; set; }
    public DateOnly SignedOn { get; set; }
    public long ValueBeforeTaxDelta { get; set; }
    public long TotalDelta { get; set; }
    public Guid? ChangeRequestId { get; set; }
    public string? Note { get; set; }
    public bool Cancelled { get; set; }
    public string? CancelReason { get; set; }
    public DateTimeOffset CreatedAt { get; set; }
    public string CreatedByName { get; set; } = "";
}

public sealed class Installment
{
    public Guid Id { get; set; } = Guid.CreateVersion7();
    public Guid ContractId { get; set; }
    public int Order { get; set; }
    public required string Title { get; set; }
    public DateOnly DueOn { get; set; }
    public long Amount { get; set; }
    public bool Cancelled { get; set; }
    public string? CancelReason { get; set; }
    public Guid? AppendixId { get; set; }
    public DateTimeOffset? RemindedSoonAt { get; set; }
    public DateTimeOffset? RemindedDueAt { get; set; }
    public DateOnly? LastOverdueRemindOn { get; set; }
    public List<Collection> Collections { get; set; } = [];
}

public sealed class Collection
{
    public Guid Id { get; set; } = Guid.CreateVersion7();
    public Guid InstallmentId { get; set; }
    public DateOnly Date { get; set; }
    public long Amount { get; set; }
    public Guid LedgerEntryId { get; set; }
    public DateTimeOffset CreatedAt { get; set; }
    public string CreatedByName { get; set; } = "";
}
