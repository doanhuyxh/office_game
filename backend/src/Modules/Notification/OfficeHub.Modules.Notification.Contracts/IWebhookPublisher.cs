namespace OfficeHub.Modules.Notification.Contracts;

public interface IWebhookPublisher
{
    Task PublishAsync(IReadOnlyCollection<Guid> userIds, string eventType, object data, CancellationToken ct = default);
}

public static class WebhookEvents
{
    public const string Notification = "notification";
    public const string ChatMessage = "chat.message";
    public const string ChatMention = "chat.mention";
    public const string MeetingTurn = "meeting.turn";
    public const string TaskColumnEntered = "task.column_entered";
    public const string Ping = "ping";
}
