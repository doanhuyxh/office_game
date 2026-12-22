namespace OfficeHub.Modules.Projects.Domain;

public static class DependencyRules
{
    public const int MaxDependencies = 10;

    public static string? Error(Guid taskId, IReadOnlyCollection<Guid> dependsOn, IReadOnlySet<Guid> sameProject, IEnumerable<(Guid Task, Guid DependsOn)> edges)
    {
        if (dependsOn.Count > MaxDependencies) return $"Tối đa {MaxDependencies} việc phải chờ";
        if (dependsOn.Contains(taskId)) return "Việc không thể chờ chính nó";
        if (dependsOn.Any(d => !sameProject.Contains(d))) return "Chỉ chờ được việc trong cùng dự án";
        var next = edges.GroupBy(e => e.Task).ToDictionary(g => g.Key, g => g.Select(e => e.DependsOn).ToList());
        var seen = new HashSet<Guid>();
        var stack = new Stack<Guid>(dependsOn);
        while (stack.Count > 0)
        {
            var cur = stack.Pop();
            if (cur == taskId) return "Tạo vòng chờ nhau — kiểm tra lại các việc phải chờ";
            if (!seen.Add(cur)) continue;
            foreach (var n in next.GetValueOrDefault(cur) ?? []) stack.Push(n);
        }
        return null;
    }

    public static HashSet<Guid> ReadyColumnIds(IEnumerable<ColumnInfo> columns, bool sequential)
    {
        var cols = columns.OrderBy(c => c.Position).ThenBy(c => c.Id).ToList();
        var first = cols.FindIndex(c => c.UnblocksDependents);
        return cols.Where((c, i) => c.IsDone || c.UnblocksDependents || (sequential && first >= 0 && i >= first)).Select(c => c.Id).ToHashSet();
    }

    public static bool IsReady(bool completed, Guid columnId, IReadOnlySet<Guid> readyColumns) => completed || readyColumns.Contains(columnId);

    public static string? StartError(int unfinishedDependencies, bool leavingFirstColumn, bool byBot) =>
        byBot && leavingFirstColumn && unfinishedDependencies > 0
            ? $"Việc còn chờ {unfinishedDependencies} việc khác chưa xong — làm việc khác trước, sẽ có thông báo khi việc này sẵn sàng"
            : null;

    public static bool BecameReady(bool taskDone, int unfinishedBefore, int unfinishedAfter) =>
        !taskDone && unfinishedBefore > 0 && unfinishedAfter == 0;

    public static bool ShouldWarnRegressed(bool dependentDone, bool dependentInFirstColumn) => !dependentDone && !dependentInFirstColumn;
}
