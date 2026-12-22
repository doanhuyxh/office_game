using System.Text.Json;
using System.Text.RegularExpressions;

namespace OfficeHub.Modules.Notification.Contracts;

public interface ITelegramWakeup
{
    Task TaskAssignedAsync(Guid assigneeUserId, string employeeCode, Guid projectId, Guid taskId, string taskCode, CancellationToken ct = default);

    Task TaskReturnedAsync(Guid assigneeUserId, string employeeCode, Guid projectId, Guid taskId, string taskCode, CancellationToken ct = default);

    Task TaskReadyAsync(Guid assigneeUserId, string employeeCode, Guid projectId, Guid taskId, string taskCode, CancellationToken ct = default);

    Task TaskColumnEnteredAsync(Guid followerUserId, string followerCode, Guid projectId, Guid taskId, string taskCode, Guid columnId, string? assigneeCode,
        CancellationToken ct = default);

    Task TaskClosedAsync(Guid userId, string employeeCode, Guid projectId, Guid taskId, string taskCode, CancellationToken ct = default);

    Task TaskMentionedAsync(Guid userId, string employeeCode, Guid projectId, Guid taskId, string taskCode, Guid commentId, CancellationToken ct = default);

    Task ChatMentionedAsync(Guid userId, string employeeCode, Guid conversationId, Guid messageId, CancellationToken ct = default);

    Task MeetingTurnAsync(Guid userId, string employeeCode, Guid sessionId, Guid conversationId, CancellationToken ct = default);

    Task<(bool Ok, string Message)> SendTestAsync(CancellationToken ct = default);
}

public static partial class TelegramRules
{
    public const string Assigned = "assigned", Returned = "returned", Mentioned = "mentioned";
    public const string Ready = "ready";
    public const string ColumnEntered = "column_entered";
    public const string Closed = "task_closed";
    public const string ChatMention = "chat_mention";
    public const string MeetingTurn = "meeting_turn";

    public static string WakeMessage(string employeeCode, Guid projectId, Guid taskId, string taskCode, string @event, Guid? commentId = null)
    {
        var d = new Dictionary<string, string>
        {
            ["employee_code"] = employeeCode, ["project_id"] = projectId.ToString(), ["task_id"] = taskId.ToString(), ["task_code"] = taskCode, ["event"] = @event,
        };
        if (commentId is { } c) d["comment_id"] = c.ToString();
        return JsonSerializer.Serialize(d);
    }

    public static string ColumnWakeMessage(string followerCode, Guid projectId, Guid taskId, string taskCode, Guid columnId, string? assigneeCode)
    {
        var d = new Dictionary<string, string>
        {
            ["employee_code"] = followerCode, ["project_id"] = projectId.ToString(), ["task_id"] = taskId.ToString(), ["task_code"] = taskCode, ["event"] = ColumnEntered,
            ["column_id"] = columnId.ToString(),
        };
        if (!string.IsNullOrWhiteSpace(assigneeCode)) d["assignee_code"] = assigneeCode;
        return JsonSerializer.Serialize(d);
    }

    public static string ChatWakeMessage(string employeeCode, Guid conversationId, Guid messageId) =>
        JsonSerializer.Serialize(new Dictionary<string, string>
        {
            ["employee_code"] = employeeCode, ["event"] = ChatMention, ["conversation_id"] = conversationId.ToString(), ["message_id"] = messageId.ToString(),
        });

    public static string MeetingWakeMessage(string employeeCode, Guid sessionId, Guid conversationId) =>
        JsonSerializer.Serialize(new Dictionary<string, string>
        {
            ["employee_code"] = employeeCode, ["event"] = MeetingTurn, ["session_id"] = sessionId.ToString(), ["conversation_id"] = conversationId.ToString(),
        });

    [GeneratedRegex("^(-?[0-9]{1,20}|@[A-Za-z][A-Za-z0-9_]{4,31})$")]
    public static partial Regex ChatId();

    [GeneratedRegex("^[0-9]{5,15}:[A-Za-z0-9_-]{30,64}$")]
    public static partial Regex BotToken();
}
