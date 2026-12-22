namespace OfficeHub.BuildingBlocks.Office;

public static class AgentMeetingLiveRoute
{
    public const string Path = "/api/meetings/internal/live";
    public const string KeyHeader = "X-Chat-Key";
    public const int PollSeconds = 3;
}

public sealed record AgentMeetingLive(Guid SessionId, string RoomId, string RoomName, string Topic, int TurnsUsed, int MaxTurns,
    DateTimeOffset ExpiresAt, Guid? SpeakerUserId, IReadOnlyList<AgentMeetingLiveBot> Bots);

public sealed record AgentMeetingLiveBot(Guid UserId, string Name);
