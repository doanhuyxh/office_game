namespace OfficeHub.Modules.Audit.Domain;

public sealed class AiSessionUsage
{
    public Guid Id { get; set; } = Guid.CreateVersion7();
    public Guid UserId { get; set; }
    public string SourceId { get; set; } = "";
    public string Kind { get; set; } = "other";
    public Guid? TaskId { get; set; }
    public Guid? ProjectId { get; set; }
    public string? TaskCode { get; set; }
    public string Executor { get; set; } = "other";
    public string Status { get; set; } = "done";
    public DateTimeOffset StartedAt { get; set; }
    public DateTimeOffset FinishedAt { get; set; }
    public int? Turns { get; set; }
    public decimal? CostUsd { get; set; }
    public DateTimeOffset ReceivedAt { get; set; }
    public List<AiSessionModel> Models { get; set; } = [];
}

public sealed class AiSessionModel
{
    public Guid Id { get; set; } = Guid.CreateVersion7();
    public Guid SessionId { get; set; }
    public string Model { get; set; } = "";
    public long? InputTokens { get; set; }
    public long? OutputTokens { get; set; }
    public long? CacheReadTokens { get; set; }
    public long? CacheWriteTokens { get; set; }
    public decimal? CostUsd { get; set; }
}
