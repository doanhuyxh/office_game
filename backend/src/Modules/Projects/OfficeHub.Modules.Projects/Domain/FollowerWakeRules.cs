namespace OfficeHub.Modules.Projects.Domain;

public static class FollowerWakeRules
{
    public sealed record Follower(Guid? UserId, bool IsBot, bool IsActive, Guid EmployeeId = default);

    public static bool ShouldWake(IReadOnlyList<ColumnInfo> columns, Guid from, Guid to) =>
        from != to && columns.FirstOrDefault(c => c.Id == to) is { WakeFollowers: true };

    public static List<Guid> BotTargets(IEnumerable<Follower> followers, Guid? actorUserId, IReadOnlyCollection<Guid>? wakeBotIds = null) =>
        followers.Where(f => f is { IsBot: true, IsActive: true, UserId: not null } && f.UserId != actorUserId
                && (wakeBotIds is not { Count: > 0 } || wakeBotIds.Contains(f.EmployeeId)))
            .Select(f => f.UserId!.Value).Distinct().ToList();

    public static List<Guid> NormalizeBotIds(IEnumerable<Guid>? ids, bool wakeFollowers) =>
        wakeFollowers ? (ids ?? []).Where(i => i != Guid.Empty).Distinct().ToList() : [];

    public static string? BotIdsError(IReadOnlyCollection<Guid> ids, IReadOnlySet<Guid> memberBotIds) =>
        ids.All(memberBotIds.Contains) ? null : "Chỉ chọn được bot là thành viên dự án";
}
