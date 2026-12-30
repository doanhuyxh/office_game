using System.Security.Claims;
using System.Text.Json.Serialization;

namespace OfficeHub.Modules.Projects.Contracts;

[JsonConverter(typeof(JsonStringEnumConverter<ProjectMemberRole>))]
public enum ProjectMemberRole { Member = 0, Manager = 1 }

public sealed record ProjectRef(Guid Id, string Code, string Name, bool IsActive, IReadOnlyList<Guid> DepartmentIds, Guid? LeadDepartmentId);

public interface IProjectDirectory
{
    Task<IReadOnlyDictionary<Guid, ProjectMemberRole>> RolesOfAsync(Guid employeeId, CancellationToken ct = default);
    Task<IReadOnlySet<Guid>> VisibleToAsync(ClaimsPrincipal user, IReadOnlyCollection<Guid> projectIds, CancellationToken ct = default);
    Task<IReadOnlyList<ProjectRef>> ListAsync(CancellationToken ct = default);
    Task<ProjectRef?> GetAsync(Guid projectId, CancellationToken ct = default);
    Task<int> TransferMembershipsAsync(Guid fromEmployeeId, Guid toEmployeeId, CancellationToken ct = default);
    Task<IReadOnlyList<ChangeRequestRef>> ChangeRequestsForContractAsync(Guid salesContractId, CancellationToken ct = default);
}

public sealed record ChangeRequestRef(Guid Id, Guid ProjectId, string Code, string Title, string Status, bool Billable, decimal? EstimateManDays);
