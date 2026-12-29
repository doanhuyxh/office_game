namespace OfficeHub.BuildingBlocks.Office;

public static class OfficePresenceRoute
{
    public const string Path = "/rt/internal/office-presence";
}

public static class OfficeStatus
{
    public const string Attention = "attention";
    public const string Meeting = "meeting";
    public const string Working = "working";
    public const string Idle = "idle";
    public const string Present = "present";
    public const string Person = "person";
}

public sealed record OfficePresenceItem(Guid UserId, bool Bot, string Status, string? Detail);
