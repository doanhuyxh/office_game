namespace OfficeHub.Modules.Documents.Contracts;

public interface ILegacyDocumentProjects
{
    Task<IReadOnlyList<LegacyProject>> ListAsync(CancellationToken ct = default);
}

public sealed record LegacyProjectMember(Guid EmployeeId, int Role, DateTimeOffset AddedAt);

public sealed record LegacyProject(Guid Id, string Code, string Name, string? Description, bool Closed, Guid? DepartmentId, DateTimeOffset CreatedAt,
    string? CreatedByName, IReadOnlyList<LegacyProjectMember> Members);
