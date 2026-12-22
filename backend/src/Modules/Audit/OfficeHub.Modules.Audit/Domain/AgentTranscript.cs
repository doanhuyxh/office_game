namespace OfficeHub.Modules.Audit.Domain;

public sealed class AgentTranscript
{
    public Guid Id { get; set; } = Guid.CreateVersion7();
    public Guid UserId { get; set; }
    public string Key { get; set; } = "";
    public string Kind { get; set; } = "task";
    public string SessionId { get; set; } = "";
    public string? Cwd { get; set; }
    public string? Branch { get; set; }
    public string? SummaryEncrypted { get; set; }
    public string Sha256 { get; set; } = "";
    public long SizeBytes { get; set; }
    public string StorageKey { get; set; } = "";
    public DateTimeOffset CreatedAt { get; set; }
    public DateTimeOffset UpdatedAt { get; set; }
    public DateTimeOffset ExpiresAt { get; set; }
}
