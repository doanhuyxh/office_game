namespace OfficeHub.Modules.Meetings.Contracts;

public sealed record MeetingSpeakGate(Guid SessionId, bool IsAttendee, string? Denied);

public static class AgentMeetingTurnsText
{
    public const string NotAttendee = "Phòng đang có cuộc họp agent — chỉ bot dự họp được nhắn vào kênh phòng lúc này";
    public const string EditBlocked = "Phòng đang có cuộc họp agent — bot không sửa tin trong kênh phòng lúc đang họp";
}

public interface IAgentMeetingTurns
{
    Task<MeetingSpeakGate?> GateAsync(string roomId, Guid userId, CancellationToken ct = default);

    Task<IReadOnlyList<Guid>> OnMessageAsync(string roomId, Guid conversationId, Guid senderUserId, IReadOnlyList<Guid> mentionedUserIds,
        CancellationToken ct = default);
}

public interface IMeetingRoomChannel
{
    Task<Guid?> ConversationIdAsync(string roomId, CancellationToken ct = default);

    Task EnsureMembersAsync(string roomId, IReadOnlyCollection<Guid> userIds, CancellationToken ct = default);

    Task PostSystemAsync(string roomId, string text, CancellationToken ct = default);
}
