namespace OfficeHub.Modules.Projects.Domain;

public static class ClosedTaskWakeRules
{
    public static bool ShouldWake(IReadOnlyList<ColumnInfo> columns, Guid from, Guid to) =>
        from != to && columns.FirstOrDefault(c => c.Id == to) is { IsDone: true } && columns.FirstOrDefault(c => c.Id == from) is not { IsDone: true };

    public static List<Guid> BotTargets(IEnumerable<FollowerWakeRules.Follower> people) =>
        people.Where(f => f is { IsBot: true, IsActive: true, UserId: not null }).Select(f => f.UserId!.Value).Distinct().ToList();
}
