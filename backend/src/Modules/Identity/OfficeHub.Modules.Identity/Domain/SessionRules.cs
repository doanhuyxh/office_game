using System.Globalization;
using System.Security.Cryptography;
using System.Text;
using OfficeHub.BuildingBlocks.Configuration;

namespace OfficeHub.Modules.Identity.Domain;

public static class SessionRules
{
    public const string LoginAtKey = ".officehub.login_at";
    public const string SessionIdKey = ".officehub.sid";
    public static readonly TimeSpan TouchInterval = TimeSpan.FromMinutes(5);
    public static readonly TimeSpan Retention = TimeSpan.FromDays(90);

    public enum Verdict { Ok, Idle, TooOld }

    public static Verdict Check(DateTimeOffset? lastActivity, DateTimeOffset? loginAt, DateTimeOffset now, SessionSettings s)
    {
        if (lastActivity is { } last && now - last > s.Idle) return Verdict.Idle;
        if (s.MaxAge is { } max && loginAt is { } login && now - login > max) return Verdict.TooOld;
        return Verdict.Ok;
    }

    public static bool IsExpired(UserSession session, DateTimeOffset now, SessionSettings s) =>
        Check(session.LastSeenAt + TouchInterval, session.SignedInAt, now, s) != Verdict.Ok;

    public static List<UserSession> OverLimit(IEnumerable<UserSession> active, Guid keep, int maxDevices) =>
        active.OrderByDescending(x => x.Id == keep).ThenByDescending(x => x.LastSeenAt).ThenByDescending(x => x.Id)
            .Skip(Math.Max(1, maxDevices)).ToList();

    public static string DeviceKey(string? browser, string? os)
    {
        var name = browser ?? "";
        var space = name.LastIndexOf(' ');
        if (space > 0 && space < name.Length - 1 && char.IsAsciiDigit(name[space + 1])) name = name[..space];
        return $"{name}|{os}";
    }

    public static bool ShouldAlertNewSignIn(bool isBot, DateTimeOffset? previousLoginAt, SessionStart start) =>
        !isBot && previousLoginAt is not null && (start.HasOtherActive || !start.KnownDevice);

    public static Guid LegacySessionId(Guid userId, string? securityStamp, DateTimeOffset anchor) =>
        new(SHA256.HashData(Encoding.UTF8.GetBytes(
            string.Create(CultureInfo.InvariantCulture, $"officehub.session|{userId}|{securityStamp}|{anchor.ToUniversalTime():O}"))).AsSpan(0, 16));

    public static DateTimeOffset? ReadLoginAt(IDictionary<string, string?> items) =>
        items.TryGetValue(LoginAtKey, out var v) && DateTimeOffset.TryParse(v, CultureInfo.InvariantCulture, DateTimeStyles.RoundtripKind, out var t) ? t : null;

    public static void WriteLoginAt(IDictionary<string, string?> items, DateTimeOffset at) =>
        items[LoginAtKey] = at.ToUniversalTime().ToString("O", CultureInfo.InvariantCulture);

    public static Guid? ReadSessionId(IDictionary<string, string?> items) =>
        items.TryGetValue(SessionIdKey, out var v) && Guid.TryParse(v, out var id) ? id : null;

    public static void WriteSessionId(IDictionary<string, string?> items, Guid id) => items[SessionIdKey] = id.ToString();
}
