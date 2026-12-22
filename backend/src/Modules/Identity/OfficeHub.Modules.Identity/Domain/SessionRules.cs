using System.Globalization;
using OfficeHub.BuildingBlocks.Configuration;

namespace OfficeHub.Modules.Identity.Domain;

public static class SessionRules
{
    public const string LoginAtKey = ".officehub.login_at";

    public enum Verdict { Ok, Idle, TooOld }

    public static Verdict Check(DateTimeOffset? lastActivity, DateTimeOffset? loginAt, DateTimeOffset now, SessionSettings s)
    {
        if (lastActivity is { } last && now - last > s.Idle) return Verdict.Idle;
        if (s.MaxAge is { } max && loginAt is { } login && now - login > max) return Verdict.TooOld;
        return Verdict.Ok;
    }

    public static DateTimeOffset? ReadLoginAt(IDictionary<string, string?> items) =>
        items.TryGetValue(LoginAtKey, out var v) && DateTimeOffset.TryParse(v, CultureInfo.InvariantCulture, DateTimeStyles.RoundtripKind, out var t) ? t : null;

    public static void WriteLoginAt(IDictionary<string, string?> items, DateTimeOffset at) =>
        items[LoginAtKey] = at.ToUniversalTime().ToString("O", CultureInfo.InvariantCulture);
}
