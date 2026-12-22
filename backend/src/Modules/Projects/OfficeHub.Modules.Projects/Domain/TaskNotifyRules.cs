namespace OfficeHub.Modules.Projects.Domain;

public static class TaskNotifyRules
{
    public const int MaxBody = 300;

    public static List<Guid> Recipients(IEnumerable<(Guid? UserId, bool IsActive)> members, Guid actorUserId, IEnumerable<Guid> alreadyNotified)
    {
        var skip = alreadyNotified.Append(actorUserId).ToHashSet();
        return members.Where(m => m.IsActive && m.UserId is { } u && !skip.Contains(u)).Select(m => m.UserId!.Value).Distinct().ToList();
    }

    public static string Body(string s) => s.Length > MaxBody ? s[..MaxBody] + "…" : s;
}
