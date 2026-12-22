using OfficeHub.BuildingBlocks.Auditing;
namespace OfficeHub.Modules.Organization.Domain;

public abstract class Entity
{
    public Guid Id { get; set; } = Guid.CreateVersion7();
    public DateTimeOffset CreatedAt { get; set; }
    public DateTimeOffset UpdatedAt { get; set; }
    public DateTimeOffset? DeletedAt { get; set; }
}

[Audited]
public sealed class Department : Entity
{
    public const int CodeMaxLength = 30, MapZoneMaxLength = 50;

    public required string Name { get; set; }
    public string? Code { get; set; }
    public Guid? ParentId { get; set; }
    public Guid? HeadEmployeeId { get; set; }
    public string? MapZone { get; set; }
    public int SortOrder { get; set; }
    public string? Description { get; set; }
    public string? Guide { get; set; }
    public DateTimeOffset? GuideUpdatedAt { get; set; }
    public string? GuideUpdatedByName { get; set; }
}

[Audited]
public sealed class Position : Entity
{
    public required string Name { get; set; }
    public int Level { get; set; }
    public int SortOrder { get; set; }
    public bool SelfPublishDocuments { get; set; }
    public int FinancePermissions { get; set; }
    public bool ManageTaskColumns { get; set; }
    public bool PostNewsViaAi { get; set; }
    public string? Description { get; set; }
    public string? Guide { get; set; }
    public DateTimeOffset? GuideUpdatedAt { get; set; }
    public string? GuideUpdatedByName { get; set; }
}

public enum EmployeeStatus
{
    Probation = 0,
    Active = 1,
    Resigned = 2,
}

[Audited]
public sealed class Employee : Entity
{
    public const int EmailMaxLength = 256, NoteMaxLength = 2000;

    public required string Code { get; set; }
    public required string FullName { get; set; }
    public string? Email { get; set; }
    public string? Phone { get; set; }
    public DateOnly? DateOfBirth { get; set; }
    public Guid? DepartmentId { get; set; }
    public Guid? PositionId { get; set; }
    public string? JobTitle { get; set; }
    public Guid? ManagerId { get; set; }
    public EmployeeStatus Status { get; set; } = EmployeeStatus.Probation;
    public DateOnly JoinedAt { get; set; }
    public DateOnly? LeftAt { get; set; }
    public Guid? UserId { get; set; }
    public string? Note { get; set; }

    public string? CurrentAddress { get; set; }
    public string? PermanentAddress { get; set; }
    public string? EmergencyContactName { get; set; }
    public string? EmergencyContactRelation { get; set; }
    public string? EmergencyContactPhone { get; set; }
    public string? AvatarKey { get; set; }
    public string? IdNumberEncrypted { get; set; }
    public DateOnly? IdIssuedOn { get; set; }
    public string? IdIssuedPlace { get; set; }
    public string? BankName { get; set; }
    public string? BankAccountEncrypted { get; set; }
    public string? BankAccountHolder { get; set; }
}

public enum ProfileRequestStatus { Pending = 0, Approved = 1, Rejected = 2, Cancelled = 3 }

[Audited]
public sealed class ProfileChangeRequest
{
    public Guid Id { get; set; } = Guid.CreateVersion7();
    public Guid EmployeeId { get; set; }
    public ProfileRequestStatus Status { get; set; }
    public string DataEncrypted { get; set; } = "";
    public string? Note { get; set; }
    public DateTimeOffset CreatedAt { get; set; }
    public DateTimeOffset? DecidedAt { get; set; }
    public string? DecidedByName { get; set; }
    public string? RejectReason { get; set; }
}
