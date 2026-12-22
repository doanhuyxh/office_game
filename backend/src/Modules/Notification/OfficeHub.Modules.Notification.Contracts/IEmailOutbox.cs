namespace OfficeHub.Modules.Notification.Contracts;

public sealed record EmailFailureDto(Guid Id, string? To, string Title, string Category, int Attempts, string? Error, DateTimeOffset CreatedAt,
    bool GaveUp);

public sealed record EmailQueueStats(int Pending, DateTimeOffset? OldestPendingAt, int Retrying, int Sent24h, int Failed, int Skipped30d,
    DateTimeOffset? LastSentAt, IReadOnlyList<EmailFailureDto> RecentFailures);

public interface IEmailOutbox
{
    Task<EmailQueueStats> StatsAsync(CancellationToken ct = default);

    Task<int> RetryFailedAsync(CancellationToken ct = default);
}
