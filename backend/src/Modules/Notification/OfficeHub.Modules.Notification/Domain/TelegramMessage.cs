namespace OfficeHub.Modules.Notification.Domain;

public enum TelegramStatus { Pending, Sent, Failed }

public sealed class TelegramMessage
{
    public Guid Id { get; set; } = Guid.CreateVersion7();
    public string Kind { get; set; } = "";
    public string ChatId { get; set; } = "";
    public string Text { get; set; } = "";
    public Guid? UserId { get; set; }
    public Guid? TaskId { get; set; }
    public DateTimeOffset CreatedAt { get; set; }
    public TelegramStatus Status { get; set; } = TelegramStatus.Pending;
    public int Attempts { get; set; }
    public DateTimeOffset? NextAttemptAt { get; set; }
    public DateTimeOffset? SentAt { get; set; }
    public int? ResponseStatus { get; set; }
    public string? Error { get; set; }
}

public static class TelegramQueueRules
{
    public const int MaxAttempts = 5;
    public static readonly TimeSpan KeepMessages = TimeSpan.FromDays(30);
    public static readonly TimeSpan Timeout = TimeSpan.FromSeconds(10);

    public static bool Retryable(int? status) => status is null or 429 or >= 500;

    public static DateTimeOffset? NextAttempt(int attempts, DateTimeOffset now, int? retryAfterSeconds = null)
    {
        if (attempts >= MaxAttempts) return null;
        if (retryAfterSeconds is { } s) return now.AddSeconds(Math.Clamp(s, 1, 3600));
        return now + (attempts switch { 1 => TimeSpan.FromSeconds(30), 2 => TimeSpan.FromMinutes(2), 3 => TimeSpan.FromMinutes(10), _ => TimeSpan.FromMinutes(30) });
    }
}
