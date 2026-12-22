namespace OfficeHub.Modules.Projects.Domain;

public readonly record struct WaitEvent(DateTimeOffset At, bool ByBot, Guid? ActorEmployeeId, bool Counts);

public static class BotWaitRules
{
    public static DateTimeOffset? WaitingSince(IEnumerable<WaitEvent> events, Guid assigneeEmployeeId)
    {
        foreach (var e in events.OrderByDescending(e => e.At))
        {
            if (!e.ByBot) return null;
            if (!e.Counts) continue;
            return e.ActorEmployeeId == assigneeEmployeeId ? e.At : null;
        }
        return null;
    }

    public static bool AwaitingHuman(IEnumerable<WaitEvent> events, Guid assigneeEmployeeId, bool assigneeIsBot) =>
        assigneeIsBot && WaitingSince(events, assigneeEmployeeId) is not null;

    public static bool AwaitingApproval(IEnumerable<TaskColumn> columns, Guid columnId)
    {
        var ordered = columns.OrderBy(c => c.Position).ToList();
        var i = ordered.FindIndex(c => c.Id == columnId);
        return i >= 0 && i + 1 < ordered.Count && ordered[i + 1].ApproverOnly;
    }

    public static bool Counts(TaskActivityKind kind) => kind is TaskActivityKind.Moved or TaskActivityKind.Assigned;
}
