namespace OfficeHub.BuildingBlocks.Office;

public static class BotWaitingRoute
{
    public const string Path = "/api/projects/internal/bot-waiting";
    public const int PollSeconds = 30;
    public const int MaxUsers = 200;
    public const int MaxTasks = 10;
    public const string Approval = "approval";
    public const string Reply = "reply";
}

public sealed record BotWaitingQuery(IReadOnlyList<Guid> UserIds);

public sealed record BotWaitingTask(Guid TaskId, Guid ProjectId, string Code, string Title, string Column, string Kind, DateTimeOffset Since);

public sealed record BotWaiting(Guid UserId, IReadOnlyList<BotWaitingTask> Tasks);
