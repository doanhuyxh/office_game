using OfficeHub.BuildingBlocks.Auditing;
namespace OfficeHub.Modules.LaborContracts.Domain;

public enum ContractType
{
    Indefinite = 0,
    Fixed = 1,
    Probation = 2,
}

public enum ContractStatus { Upcoming, Active, Expired, Terminated }

public sealed class StoredFile
{
    public string? Key { get; set; }
    public string? Name { get; set; }
    public string? ContentType { get; set; }
    public long? Size { get; set; }
}

[Audited]
public sealed class LaborContract
{
    public Guid Id { get; set; } = Guid.CreateVersion7();
    public Guid EmployeeId { get; set; }
    public required string Number { get; set; }
    public ContractType Type { get; set; }
    public DateOnly? SignedDate { get; set; }
    public DateOnly StartDate { get; set; }
    public DateOnly? EndDate { get; set; }
    public string? JobTitle { get; set; }
    public string? SalaryEncrypted { get; set; }
    public string? AllowanceEncrypted { get; set; }
    public string? Note { get; set; }

    public DateOnly? TerminatedOn { get; set; }
    public string? TerminationReason { get; set; }

    public StoredFile File { get; set; } = new();
    public List<ContractAmendment> Amendments { get; set; } = [];

    public DateTimeOffset? Reminded30At { get; set; }
    public DateTimeOffset? Reminded7At { get; set; }
    public DateTimeOffset? Reminded3At { get; set; }
    public DateTimeOffset? OverdueRemindedAt { get; set; }

    public DateTimeOffset CreatedAt { get; set; }
    public DateTimeOffset? UpdatedAt { get; set; }
    public DateTimeOffset? DeletedAt { get; set; }
}

[Audited]
public sealed class ContractAmendment
{
    public Guid Id { get; set; } = Guid.CreateVersion7();
    public Guid ContractId { get; set; }
    public required string Number { get; set; }
    public DateOnly EffectiveDate { get; set; }
    public required string Content { get; set; }
    public string? SalaryEncrypted { get; set; }
    public string? AllowanceEncrypted { get; set; }
    public StoredFile File { get; set; } = new();
    public DateTimeOffset CreatedAt { get; set; }
}

[Audited]
public sealed class ContractTemplate
{
    public Guid Id { get; set; } = Guid.CreateVersion7();
    public required string Name { get; set; }
    public ContractType? ContractType { get; set; }
    public StoredFile File { get; set; } = new();
    public List<string> Fields { get; set; } = [];
    public DateTimeOffset CreatedAt { get; set; }
    public string? CreatedByName { get; set; }
}
