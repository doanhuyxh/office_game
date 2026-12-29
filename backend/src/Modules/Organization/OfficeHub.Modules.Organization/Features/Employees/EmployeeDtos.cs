using OfficeHub.Modules.Identity.Contracts;

namespace OfficeHub.Modules.Organization.Features.Employees;

public sealed record EmployeeListItem(
    Guid Id, string Code, string FullName, string? Email, string? Phone,
    Guid? DepartmentId, string? DepartmentName, Guid? PositionId, string? PositionName, int? PositionLevel, string? JobTitle,
    Guid? ManagerId, string? ManagerName, string? Status, DateOnly? JoinedAt, DateOnly? LeftAt,
    Guid? UserId, AccountSummary? Account, string? AvatarUrl = null);

public sealed record EmployeeSummary(Guid Id, string Code, string FullName, Guid? DepartmentId, string? DepartmentName,
    string? PositionName, int? PositionLevel, string? JobTitle, Guid? ManagerId, string? ManagerCode, string? ManagerName,
    DateOnly JoinedAt, DateOnly? LeftAt, string Status);

public sealed record AccountSummary(string UserName, IReadOnlyList<string> Roles, bool IsActive, bool MustChangePassword,
    bool InvitePending, DateTimeOffset? LastLoginAt, bool TwoFactorEnabled = false, bool IsBot = false)
{
    public static AccountSummary From(AccountInfo a) =>
        new(a.UserName, a.Roles, a.IsActive, a.MustChangePassword, a.InvitePending, a.LastLoginAt, a.TwoFactorEnabled, a.IsBot);
}

public sealed record EmployeeDetail(EmployeeListItem Employee, DateOnly? DateOfBirth, string? Note, int SubordinateCount);

public sealed record UpsertEmployeeRequest(
    string? Code, string FullName, string? Email, string? Phone, DateOnly? DateOfBirth,
    Guid? DepartmentId, Guid? PositionId, Guid? ManagerId, string? Status, DateOnly JoinedAt, string? Note, string? JobTitle = null);

public sealed record ResignRequest(DateOnly LeftAt);

public sealed record CreateAccountRequest(string Mode, string? UserName, string[]? Roles);

public sealed record SetRolesRequest(string[] Roles);

public sealed record SetBotRequest(bool IsBot);

public sealed record AccountCreatedResponse(Guid UserId, string UserName, string? TempPassword, bool InviteSent);

public sealed record TempPasswordResponse(string TempPassword);

public sealed record NextCodeResponse(string Code);

public sealed record EmployeeOfficeStatus(Guid EmployeeId, string Status, string? Detail);
public sealed record OfficePresenceResponse(bool Available, List<EmployeeOfficeStatus> Items);
