namespace OfficeHub.Modules.Projects.Domain;

public static class ProjectRecentRules
{
    public static List<T> Order<T>(IEnumerable<T> rows, Func<T, DateTimeOffset?> lastWorked) =>
        rows.OrderBy(r => lastWorked(r) is null).ThenByDescending(r => lastWorked(r) ?? DateTimeOffset.MinValue).ToList();
}
