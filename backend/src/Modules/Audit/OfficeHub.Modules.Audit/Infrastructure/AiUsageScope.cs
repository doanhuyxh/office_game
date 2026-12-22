using System.Security.Claims;
using OfficeHub.BuildingBlocks.Auth;
using OfficeHub.Modules.Audit.Domain;
using OfficeHub.Modules.Organization.Contracts;

namespace OfficeHub.Modules.Audit.Infrastructure;

internal sealed record AiUsageScope(IReadOnlySet<Guid>? UserIds, IReadOnlyDictionary<Guid, EmployeeRef> Employees)
{
    public bool Contains(Guid userId) => UserIds is null || UserIds.Contains(userId);

    public static async Task<AiUsageScope?> ResolveAsync(ClaimsPrincipal user, IEmployeeDirectory dir, DateOnly from, DateOnly to,
        Guid? departmentId, CancellationToken ct)
    {
        if (user.GetUserId() is not { } me) return null;
        var isHr = user.IsHr();
        if (!isHr && !user.IsInRole(Roles.Manager)) return null;

        var employees = await dir.ListEmployedAsync(from, to, ct);
        var byUser = employees.Where(e => e.UserId is not null).GroupBy(e => e.UserId!.Value).ToDictionary(g => g.Key, g => g.First());

        IEnumerable<EmployeeRef>? pool = null;
        if (!isHr)
        {
            var visible = new HashSet<Guid>();
            if (await dir.GetByUserIdAsync(me, ct) is { } meEmp)
            {
                visible.UnionWith(await dir.GetSubordinateIdsAsync(meEmp.Id, ct));
                visible.Add(meEmp.Id);
            }
            pool = employees.Where(e => visible.Contains(e.Id));
        }
        if (departmentId is { } dep)
        {
            var deps = AiUsageRules.WithDescendants(dep, (await dir.ListDepartmentsAsync(ct)).Select(d => (d.Id, d.ParentId)));
            pool = (pool ?? employees).Where(e => e.DepartmentId is { } d && deps.Contains(d));
        }
        if (pool is null) return new AiUsageScope(null, byUser);

        var ids = pool.Where(e => e.UserId is not null).Select(e => e.UserId!.Value).ToHashSet();
        if (!isHr && departmentId is null) ids.Add(me);
        return new AiUsageScope(ids, byUser);
    }
}
