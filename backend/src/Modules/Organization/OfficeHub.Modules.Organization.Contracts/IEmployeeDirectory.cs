namespace OfficeHub.Modules.Organization.Contracts;

public interface IEmployeeDirectory
{
    Task<EmployeeRef?> GetByUserIdAsync(Guid userId, CancellationToken ct = default);

    Task<EmployeeRef?> GetAsync(Guid employeeId, CancellationToken ct = default);

    Task<IReadOnlyDictionary<Guid, EmployeeRef>> GetManyAsync(IReadOnlyCollection<Guid> employeeIds, CancellationToken ct = default);

    Task<IReadOnlyList<EmployeeRef>> ListActiveAsync(CancellationToken ct = default);

    Task<IReadOnlyList<EmployeeMatch>> SearchActiveAsync(string? term, int limit, CancellationToken ct = default);

    Task<IReadOnlyCollection<Guid>> GetSubordinateIdsAsync(Guid managerEmployeeId, CancellationToken ct = default);
    Task<IReadOnlyList<EmployeeRef>> ListEmployedAsync(DateOnly from, DateOnly to, CancellationToken ct = default);
    Task<EmployeeProfile?> GetProfileAsync(Guid employeeId, CancellationToken ct = default);
    Task<IReadOnlyDictionary<Guid, BankAccountInfo>> GetBankAccountsAsync(IReadOnlyCollection<Guid> employeeIds, CancellationToken ct = default);
    Task<IReadOnlyList<DepartmentRef>> ListDepartmentsAsync(CancellationToken ct = default);
    Task<PositionRef?> GetPositionAsync(Guid employeeId, CancellationToken ct = default);
}

public sealed record PositionRef(Guid Id, string Name, int Level, bool SelfPublishDocuments, bool ManageTaskColumns = false, bool PostNewsViaAi = false);

public sealed record EmployeeMatch(EmployeeRef Employee, string? Title);

public sealed record DepartmentRef(Guid Id, string? Code, string Name, Guid? ParentId, Guid? HeadEmployeeId);

public sealed record BankAccountInfo(string? BankName, string Account, string? Holder);

public sealed record EmployeeProfile(EmployeeRef Employee, string? Email, string? Phone, DateOnly? DateOfBirth, string? PositionName,
    string? IdNumber = null, DateOnly? IdIssuedOn = null, string? IdIssuedPlace = null, string? PermanentAddress = null, string? CurrentAddress = null,
    string? JobTitle = null);

public sealed record EmployeeRef(
    Guid Id,
    string Code,
    string FullName,
    Guid? UserId,
    Guid? DepartmentId,
    string? DepartmentName,
    Guid? ManagerId,
    bool IsActive,
    DateOnly JoinedAt,
    DateOnly? LeftAt,
    string? AvatarUrl = null);
