namespace OfficeHub.Modules.Identity.Domain;

public enum SessionEndReason
{
    Logout, Replaced, UserRevoked, DeviceLimit, Expired, PasswordChanged, PasswordReset, TempPassword, TwoFactorChanged, TwoFactorReset,
    Deactivated, RolesChanged, HrRevoked,
}

public sealed record SessionStart(Guid Id, string? Browser, string? Os, string? Ip, DateTimeOffset SignedInAt, bool HasOtherActive, bool KnownDevice);

public sealed class UserSession
{
    public const int MaxIp = 64, MaxLabel = 60;

    public Guid Id { get; set; }
    public Guid UserId { get; set; }
    public DateTimeOffset SignedInAt { get; set; }
    public DateTimeOffset LastSeenAt { get; set; }
    public string? Ip { get; set; }
    public string? UserAgent { get; set; }
    public string? Browser { get; set; }
    public string? Os { get; set; }
    public DateTimeOffset? RevokedAt { get; set; }
    public SessionEndReason? EndReason { get; set; }
}
