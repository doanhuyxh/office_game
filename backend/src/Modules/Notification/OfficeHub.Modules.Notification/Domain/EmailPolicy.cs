namespace OfficeHub.Modules.Notification.Domain;

public static class EmailPolicy
{
    public const int MaxAttempts = 5;

    private static readonly TimeSpan[] Backoff = [TimeSpan.FromMinutes(1), TimeSpan.FromMinutes(5), TimeSpan.FromMinutes(15), TimeSpan.FromMinutes(60)];

    private static readonly string[] ReservedTlds = [".test", ".example", ".invalid", ".localhost", ".local"];
    private static readonly string[] ReservedDomains = ["example.com", "example.net", "example.org"];

    public static bool IsDeliverable(string? email)
    {
        if (string.IsNullOrWhiteSpace(email)) return false;
        var at = email.LastIndexOf('@');
        if (at <= 0 || at == email.Length - 1) return false;
        var domain = email[(at + 1)..].Trim().TrimEnd('.').ToLowerInvariant();
        if (ReservedDomains.Any(d => domain == d || domain.EndsWith("." + d))) return false;
        return !ReservedTlds.Any(t => domain.EndsWith(t)) && domain.Contains('.');
    }

    private static readonly string[] MandatoryCategories = 
        [Contracts.NotificationCategories.AccountSecurity, Contracts.NotificationCategories.NewDeviceSignIn];

    public static bool IsMandatory(string category) => MandatoryCategories.Contains(category);

    public static bool ShouldEmail(bool requested, bool userEmailEnabled, string category) =>
        requested && (userEmailEnabled || IsMandatory(category));

    public static DateTimeOffset? NextAttempt(int attempts, DateTimeOffset now) =>
        attempts >= MaxAttempts ? null : now + Backoff[Math.Min(attempts - 1, Backoff.Length - 1)];
}
