namespace OfficeHub.BuildingBlocks.Office;

public sealed record BotActivityEvent(string Id, string Kind, string? Title = null, string? Text = null, string? Path = null, string? Diff = null,
    string? Output = null, bool? Ok = null, string? Task = null, string? Model = null, int? Turns = null, decimal? CostUsd = null,
    long Seq = 0, DateTimeOffset? At = null);

public sealed record BotActivityBatch(Guid UserId, IReadOnlyList<BotActivityEvent>? Events);

public sealed record BotActivityFeedReport(IReadOnlyList<BotActivityEvent>? Events);

public static class BotActivityFeedRoute
{
    public const string Path = "/rt/internal/bot-activity-feed";

    public const string McpPath = "/mcp/activity";
    public const int McpMaxBodyBytes = 256 * 1024;
    public const int McpMaxCallsPerSecond = 5;

    public const string SessionStart = "session_start";
    public const string SessionEnd = "session_end";
    public static readonly IReadOnlySet<string> Kinds = new HashSet<string>(StringComparer.Ordinal)
    {
        SessionStart, SessionEnd, "command", "file_edit", "file_write", "file_read", "search", "thinking", "say", "tool",
    };

    public const int MaxEvents = 50;
    public const int BufferSize = 200;
    public const int MaxId = 64;
    public const int MaxTitle = 200;
    public const int MaxText = 4_000;
    public const int MaxPath = 400;
    public const int MaxDiffLines = 200;
    public const int MaxDiffChars = 16_000;
    public const int MaxOutput = 4_000;
    public const int MaxTask = 200;
    public const int MaxModel = 100;
}
