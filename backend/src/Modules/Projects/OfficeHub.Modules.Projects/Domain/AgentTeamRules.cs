using OfficeHub.BuildingBlocks.Text;

namespace OfficeHub.Modules.Projects.Domain;

public sealed record AgentLimits(int TasksPerDay, int Streak)
{
    public static readonly AgentLimits Default = new(50, 10);
}

public readonly record struct TaskEvent(DateTimeOffset At, bool ByBot, bool Counts, bool Alerted = false);

public static class AgentTeamRules
{
    public const int MaxMentions = 10;
    public const int TasksPerDayMin = 1, TasksPerDayMax = 500;
    public const int StreakMin = 1, StreakMax = 100;

    public static string TaskQuotaMessage(int limit) => $"Đã tạo {limit} việc qua trợ lý AI hôm nay — đợi ngày mai hoặc tạo trên web";
    public static string StreakMessage(int limit) => $"Việc đã qua tay bot {limit} lần liên tiếp — cần người thật xem (bình luận hoặc chuyển trạng thái trên web) trước khi bot làm tiếp";

    public static bool TaskQuotaLeft(int createdToday, int limit) => createdToday < limit;

    public static Dictionary<string, string> LimitErrors(int tasksPerDay, int streak)
    {
        var e = new Dictionary<string, string>();
        if (tasksPerDay is < TasksPerDayMin or > TasksPerDayMax) e["maxBotTasksPerDay"] = $"Số việc / ngày phải từ {TasksPerDayMin} đến {TasksPerDayMax}";
        if (streak is < StreakMin or > StreakMax) e["maxBotStreak"] = $"Số lần liên tiếp phải từ {StreakMin} đến {StreakMax}";
        return e;
    }

    public static int BotStreak(IEnumerable<TaskEvent> events)
    {
        var n = 0;
        foreach (var e in events.OrderByDescending(e => e.At))
        {
            if (!e.ByBot) break;
            if (e.Counts) n++;
        }
        return n;
    }

    public static bool StreakAllows(int streak, int limit) => streak < limit;

    public static bool StreakAlertDue(IEnumerable<TaskEvent> events)
    {
        foreach (var e in events.OrderByDescending(e => e.At))
        {
            if (!e.ByBot) return true;
            if (e.Alerted) return false;
        }
        return true;
    }

    public static string StreakAlertTitle(string taskCode, int limit) => $"Việc {taskCode} đang chờ người thật xem — bot đã thao tác {limit} lần liên tiếp";

    public static IReadOnlyList<Guid> StreakAlertRecipients(IEnumerable<(Guid? UserId, bool IsActive, bool IsBot)> managers, Guid actorUserId) =>
        managers.Where(m => m.IsActive && !m.IsBot && m.UserId is { } u && u != actorUserId).Select(m => m.UserId!.Value).Distinct().ToList();

    public static IReadOnlyList<string> MentionedCodes(string? content) => MentionCodes.Parse(content, MaxMentions);

    public static IReadOnlyList<Guid> MentionRecipients(IEnumerable<(Guid EmployeeId, string Code, Guid? UserId, bool IsActive)> members,
        IReadOnlyCollection<string> codes, Guid? authorEmployeeId, Guid? assigneeEmployeeId)
    {
        if (codes.Count == 0) return [];
        var set = new HashSet<string>(codes, StringComparer.OrdinalIgnoreCase);
        return members.Where(m => m.IsActive && m.UserId is not null && m.EmployeeId != authorEmployeeId && m.EmployeeId != assigneeEmployeeId && set.Contains(m.Code))
            .Select(m => m.UserId!.Value).Distinct().ToList();
    }

    public static IReadOnlyList<(Guid UserId, string Code)> MentionWakeTargets(IEnumerable<(Guid EmployeeId, string Code, Guid? UserId, bool IsActive)> members,
        IReadOnlyCollection<string> codes, Guid? authorEmployeeId)
    {
        if (codes.Count == 0) return [];
        var set = new HashSet<string>(codes, StringComparer.OrdinalIgnoreCase);
        return members.Where(m => m.IsActive && m.UserId is not null && m.EmployeeId != authorEmployeeId && set.Contains(m.Code))
            .Select(m => (m.UserId!.Value, m.Code)).DistinctBy(x => x.Item1).ToList();
    }
}
