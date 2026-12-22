namespace OfficeHub.Modules.Projects.Domain;

public static class ProjectDepartmentRules
{
    public const int MaxDepartments = 20;

    public static Dictionary<string, string> Errors(IReadOnlyCollection<Guid> ids, Guid? lead, IReadOnlySet<Guid> existing)
    {
        var e = new Dictionary<string, string>();
        if (ids.Count > MaxDepartments) e["departmentIds"] = $"Tối đa {MaxDepartments} phòng ban tham gia";
        else if (ids.Any(x => !existing.Contains(x))) e["departmentIds"] = "Có phòng ban không tồn tại";
        if (lead is { } l && !ids.Contains(l)) e["leadDepartmentId"] = "Phòng chủ trì phải nằm trong danh sách phòng ban tham gia";
        return e;
    }

    public static List<Guid> Normalize(IEnumerable<Guid>? ids) => (ids ?? []).Where(x => x != Guid.Empty).Distinct().ToList();

    public static IEnumerable<T> Ordered<T>(IEnumerable<T> rows, Func<T, bool> isLead, Func<T, string> name) =>
        rows.OrderByDescending(isLead).ThenBy(name, StringComparer.CurrentCulture);
}
