using System.Security.Cryptography;
using System.Text;

namespace OfficeHub.BuildingBlocks.Office;

public sealed record BotActivity(Guid UserId, string Name, string? Look, string? Zone, string Activity, bool? Busy = null, string? Task = null, bool FromRunner = false,
    BotError? Error = null);

public sealed record BotError(string Text, string? Task, Guid? TaskId, Guid? ProjectId);

public static class BotWork
{
    public const string PresencePath = "/mcp/presence";
    public const string Working = "working";
    public const string Idle = "idle";
    public const string Error = "error";
    public const string IdleBubble = "☕ Đang nghỉ";
    public const int IdleDelaySeconds = 60;
    public const int MaxTask = 80;
    public const int TaskWindowMinutes = 15;
    public const int MaxActivity = 60;
    public const int MaxError = 40;
}

public sealed record BotPresenceReport(string State, string? Task = null, string? Activity = null, string? Error = null, Guid? TaskId = null, Guid? ProjectId = null);

public sealed record BotMove(BotActivity Activity, string Place);
public sealed record OfficePlaceInfo(string Id, string Kind, string Name);
public sealed record BotMoveResult(OfficePlaceInfo Place, string Spot, double Distance, double Seconds, bool Sit);

public static class BotMoveRoute
{
    public const string Path = "/rt/internal/bot-move";
    public const string PlacesPath = "/rt/internal/office-places";
}

public sealed record BotScreenRequest(BotActivity Activity, string Mode, string? Image = null, string? Caption = null, string? DetailJson = null, string? FileJson = null,
    string? Markdown = null);

public static class BotScreenRoute
{
    public const string Path = "/rt/internal/bot-screen";
}

public static class ChatRelayRoute
{
    public const string Path = "/rt/internal/chat-message";
}

public static class BotActivityRoute
{
    public const string Path = "/rt/internal/bot-activity";
    public const string KeyHeader = "X-Internal-Key";
    public const int OnlineMinutes = 5;

    public static bool KeyMatches(string? provided, string? expected) =>
        !string.IsNullOrEmpty(provided) && !string.IsNullOrEmpty(expected)
        && CryptographicOperations.FixedTimeEquals(SHA256.HashData(Encoding.UTF8.GetBytes(provided)), SHA256.HashData(Encoding.UTF8.GetBytes(expected)));
}
