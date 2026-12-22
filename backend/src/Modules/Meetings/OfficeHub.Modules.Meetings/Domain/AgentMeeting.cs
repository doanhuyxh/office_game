using System.Text.Json.Serialization;
using OfficeHub.BuildingBlocks.Auditing;

namespace OfficeHub.Modules.Meetings.Domain;

[JsonConverter(typeof(JsonStringEnumConverter<AgentMeetingStatus>))]
public enum AgentMeetingStatus { Active, Ended }

[JsonConverter(typeof(JsonStringEnumConverter<AgentMeetingEndReason>))]
public enum AgentMeetingEndReason
{
    Stopped,
    TurnLimit,
    TimeLimit,
    AllPassed,
}

public sealed class AgentMeeting
{
    public Guid Id { get; set; } = Guid.CreateVersion7();
    public required string RoomId { get; set; }
    public required string Topic { get; set; }
    public Guid OpenedByEmployeeId { get; set; }
    public Guid OpenedByUserId { get; set; }
    public required string OpenedByName { get; set; }
    public Guid ChairEmployeeId { get; set; }
    public AgentMeetingStatus Status { get; set; } = AgentMeetingStatus.Active;
    public AgentMeetingEndReason? EndReason { get; set; }
    public string? EndedByName { get; set; }
    public int TurnsUsed { get; set; }
    public Guid? CurrentSpeakerEmployeeId { get; set; }
    public DateTimeOffset? TurnStartedAt { get; set; }
    public List<Guid> QueuedSpeakerIds { get; set; } = [];
    public int MaxTurns { get; set; }
    public int MaxMinutes { get; set; }
    public DateTimeOffset StartedAt { get; set; }
    public DateTimeOffset? EndedAt { get; set; }
    public List<AgentMeetingBot> Bots { get; set; } = [];

    public DateTimeOffset ExpiresAt => StartedAt.AddMinutes(MaxMinutes);

    public DateTimeOffset? TurnDeadline => Status == AgentMeetingStatus.Active ? TurnStartedAt?.Add(AgentMeetingTurnRules.TurnTimeout) : null;

    public void End(AgentMeetingEndReason reason, DateTimeOffset now, string? byName = null)
    {
        Status = AgentMeetingStatus.Ended;
        CurrentSpeakerEmployeeId = null;
        TurnStartedAt = null;
        QueuedSpeakerIds = [];
        EndReason = reason;
        EndedAt = now;
        EndedByName = byName;
    }
}

public sealed class AgentMeetingBot
{
    public Guid MeetingId { get; set; }
    public Guid EmployeeId { get; set; }
    public Guid UserId { get; set; }
    public required string Name { get; set; }
}

[Audited]
public sealed class AgentMeetingSettings
{
    public const int SingletonId = 1;
    public int Id { get; set; } = SingletonId;
    public int MaxTurns { get; set; }
    public int MaxMinutes { get; set; }
    public DateTimeOffset UpdatedAt { get; set; }
    public string? UpdatedByName { get; set; }
}

public sealed record BotCandidate(Guid EmployeeId, string Name, Guid? UserId, bool IsActive, bool IsBot);

public static class AgentMeetingRules
{
    public const int DefaultMaxTurns = 30;
    public const int DefaultMaxMinutes = 30;
    public const int TurnsMin = 2, TurnsMax = 200;
    public const int MinutesMin = 5, MinutesMax = 240;
    public const int MinBots = 2, MaxBots = 8;
    public const int TopicMaxLength = 300;
    public static readonly TimeSpan ExpiryInterval = TimeSpan.FromMinutes(1);

    public static List<(string Field, string Message)> ValidateOpen(string? topic, Guid chairId, IReadOnlyList<Guid> botIds,
        IReadOnlyDictionary<Guid, BotCandidate> lookup)
    {
        var e = new List<(string, string)>();
        if (string.IsNullOrWhiteSpace(topic)) e.Add(("topic", "Chủ đề là bắt buộc"));
        else if (topic.Trim().Length > TopicMaxLength) e.Add(("topic", $"Chủ đề tối đa {TopicMaxLength} ký tự"));
        if (botIds.Count < MinBots) e.Add(("botIds", $"Cần ít nhất {MinBots} bot dự họp"));
        else if (botIds.Count > MaxBots) e.Add(("botIds", $"Tối đa {MaxBots} bot mỗi cuộc họp"));
        if (botIds.Count is >= MinBots and <= MaxBots)
            foreach (var id in botIds)
            {
                if (!lookup.TryGetValue(id, out var c)) { e.Add(("botIds", "Có người dự không tồn tại")); break; }
                if (!c.IsBot || c.UserId is null) { e.Add(("botIds", $"{c.Name} không phải tài khoản bot")); break; }
                if (!c.IsActive) { e.Add(("botIds", $"{c.Name} đã nghỉ việc hoặc bị khoá")); break; }
            }
        if (!botIds.Contains(chairId)) e.Add(("chairEmployeeId", "Bot chủ trì phải nằm trong danh sách dự họp"));
        return e;
    }

    public static List<(string Field, string Message)> ValidateLimits(int maxTurns, int maxMinutes)
    {
        var e = new List<(string, string)>();
        if (maxTurns is < TurnsMin or > TurnsMax) e.Add(("maxTurns", $"Trần lượt từ {TurnsMin} đến {TurnsMax}"));
        if (maxMinutes is < MinutesMin or > MinutesMax) e.Add(("maxMinutes", $"Trần phút từ {MinutesMin} đến {MinutesMax}"));
        return e;
    }

    public static AgentMeetingEndReason? LimitReached(AgentMeeting m, DateTimeOffset now) =>
        m.Status != AgentMeetingStatus.Active ? null
        : m.TurnsUsed >= m.MaxTurns ? AgentMeetingEndReason.TurnLimit
        : now >= m.ExpiresAt ? AgentMeetingEndReason.TimeLimit
        : null;
}

public sealed record TurnChange(Guid? Next, AgentMeetingEndReason? Ended)
{
    public static readonly TurnChange None = new(null, null);
}

public static class AgentMeetingTurnRules
{
    public static readonly TimeSpan TurnTimeout = TimeSpan.FromMinutes(3);

    public static TurnChange Start(AgentMeeting m, DateTimeOffset now)
    {
        m.QueuedSpeakerIds = [];
        Grant(m, m.ChairEmployeeId, now);
        return new(m.ChairEmployeeId, null);
    }

    public static string? CanAct(AgentMeeting m, Guid botId)
    {
        if (m.Status != AgentMeetingStatus.Active) return "Cuộc họp đã kết thúc";
        if (m.CurrentSpeakerEmployeeId == botId) return null;
        var holder = m.Bots.FirstOrDefault(b => b.EmployeeId == m.CurrentSpeakerEmployeeId)?.Name ?? "bot khác";
        return $"Chưa tới lượt của bạn — đang là lượt của {holder}. Đợi được đánh thức (meeting_turn) rồi mới nói";
    }

    public static TurnChange Spoke(AgentMeeting m, Guid speakerId, IReadOnlyList<Guid> mentioned, DateTimeOffset now)
    {
        if (CanAct(m, speakerId) is not null) return TurnChange.None;
        m.TurnsUsed++;
        var queue = Attendees(m, mentioned).Where(id => id != speakerId).ToList();
        foreach (var id in m.QueuedSpeakerIds) if (!queue.Contains(id)) queue.Add(id);
        m.QueuedSpeakerIds = queue;
        return Advance(m, now, chairPassed: false);
    }

    public static TurnChange Passed(AgentMeeting m, Guid botId, DateTimeOffset now)
    {
        if (CanAct(m, botId) is not null) return TurnChange.None;
        m.TurnsUsed++;
        return Advance(m, now, chairPassed: botId == m.ChairEmployeeId);
    }

    public static string? CanAssign(AgentMeeting m, Guid byId, Guid targetId)
    {
        if (byId != m.ChairEmployeeId) return "Chỉ bot chủ trì được chỉ định lượt nói";
        if (CanAct(m, byId) is { } err) return err;
        if (targetId == m.ChairEmployeeId) return "Đang là lượt của bạn — nói luôn thay vì tự chỉ định";
        return m.Bots.Any(b => b.EmployeeId == targetId) ? null : "Bot được chỉ định không dự cuộc họp này";
    }

    public static TurnChange Assigned(AgentMeeting m, Guid targetId, DateTimeOffset now)
    {
        m.TurnsUsed++;
        if (AgentMeetingRules.LimitReached(m, now) is { } reason) { m.End(reason, now); return new(null, reason); }
        m.QueuedSpeakerIds = m.QueuedSpeakerIds.Where(id => id != targetId).ToList();
        Grant(m, targetId, now);
        return new(targetId, null);
    }

    public static TurnChange HumanSpoke(AgentMeeting m, IReadOnlyList<Guid> mentioned, DateTimeOffset now)
    {
        if (m.Status != AgentMeetingStatus.Active) return TurnChange.None;
        var picked = Attendees(m, mentioned).ToList();
        if (picked.Count == 0) return TurnChange.None;
        var queue = picked.Skip(1).ToList();
        if (m.CurrentSpeakerEmployeeId is { } holder && holder != picked[0] && !queue.Contains(holder)) queue.Add(holder);
        foreach (var id in m.QueuedSpeakerIds) if (!queue.Contains(id) && id != picked[0]) queue.Add(id);
        m.QueuedSpeakerIds = queue;
        Grant(m, picked[0], now);
        return new(picked[0], null);
    }

    public static bool TimedOut(AgentMeeting m, DateTimeOffset now) =>
        m.Status == AgentMeetingStatus.Active && m.TurnStartedAt is { } t && now - t >= TurnTimeout;

    public static string OpenNotice(AgentMeeting m) =>
        $"{m.OpenedByName} mở cuộc họp agent \"{m.Topic}\" — chủ trì: {m.Bots.FirstOrDefault(b => b.EmployeeId == m.ChairEmployeeId)?.Name ?? "bot chủ trì"}, " +
        $"{m.Bots.Count} bot dự, tối đa {m.MaxTurns} lượt / {m.MaxMinutes} phút.";

    public static string EndNotice(AgentMeeting m) => $"Cuộc họp agent \"{m.Topic}\" đã kết thúc: " + m.EndReason switch
    {
        AgentMeetingEndReason.Stopped => $"{m.EndedByName ?? "người mở"} dừng cuộc họp.",
        AgentMeetingEndReason.TurnLimit => $"đã dùng hết {m.MaxTurns} lượt phát biểu.",
        AgentMeetingEndReason.TimeLimit => $"hết {m.MaxMinutes} phút.",
        AgentMeetingEndReason.AllPassed => "không còn ai phát biểu (bot chủ trì bỏ lượt, không chỉ định ai).",
        _ => "đã đóng.",
    };

    private static TurnChange Advance(AgentMeeting m, DateTimeOffset now, bool chairPassed)
    {
        if (AgentMeetingRules.LimitReached(m, now) is { } reason) { m.End(reason, now); return new(null, reason); }
        Guid next;
        if (m.QueuedSpeakerIds.Count > 0) { next = m.QueuedSpeakerIds[0]; m.QueuedSpeakerIds = m.QueuedSpeakerIds.Skip(1).ToList(); }
        else if (chairPassed) { m.End(AgentMeetingEndReason.AllPassed, now); return new(null, AgentMeetingEndReason.AllPassed); }
        else next = m.ChairEmployeeId;
        Grant(m, next, now);
        return new(next, null);
    }

    private static void Grant(AgentMeeting m, Guid botId, DateTimeOffset now)
    {
        m.CurrentSpeakerEmployeeId = botId;
        m.TurnStartedAt = now;
    }

    private static IEnumerable<Guid> Attendees(AgentMeeting m, IReadOnlyList<Guid> ids) =>
        ids.Where(id => m.Bots.Any(b => b.EmployeeId == id)).Distinct();
}
