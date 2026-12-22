namespace OfficeHub.Modules.Audit.Domain;

public sealed class AiRequestLog
{
    public Guid Id { get; set; } = Guid.CreateVersion7();
    public DateTimeOffset OccurredAt { get; set; }
    public Guid UserId { get; set; }
    public Guid TokenId { get; set; }
    public string ClientName { get; set; } = "";
    public bool ViaOAuth { get; set; }
    public string? Tool { get; set; }
    public string Method { get; set; } = "";
    public string Path { get; set; } = "";
    public int Status { get; set; }
    public int DurationMs { get; set; }
    public string? Ip { get; set; }
    public string? UserAgent { get; set; }
    public string? RequestSummary { get; set; }
}

public static class AuditRules
{
    public const int AiRetentionDays = 180;
    public const int AiSummaryRetentionDays = 7;

    public static bool IsWrite(string method) =>
        !HttpMethodsEq(method, "GET") && !HttpMethodsEq(method, "HEAD") && !HttpMethodsEq(method, "OPTIONS");

    public static bool KeepsSummary(string method, int status) => IsWrite(method) && status is not (403 or 429);

    private static bool HttpMethodsEq(string a, string b) => string.Equals(a, b, StringComparison.OrdinalIgnoreCase);

    public static string? CleanTool(string? value) =>
        value is { Length: > 0 and <= 64 } && value.All(c => c is >= 'a' and <= 'z' or >= '0' and <= '9' or '_') ? value : null;
}

public sealed class ChangeLog
{
    public Guid Id { get; set; } = Guid.CreateVersion7();
    public DateTimeOffset OccurredAt { get; set; }
    public string Source { get; set; } = "";
    public Guid? UserId { get; set; }
    public string? UserName { get; set; }
    public string Module { get; set; } = "";
    public string Entity { get; set; } = "";
    public string EntityId { get; set; } = "";
    public string? EntityLabel { get; set; }
    public string Action { get; set; } = "";
    public string ChangesJson { get; set; } = "[]";
}
