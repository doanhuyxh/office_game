namespace OfficeHub.BuildingBlocks.Ai;

public static class AgentTranscriptRoute
{
    public const string McpPath = "/mcp/transcripts";
    public const string Path = "/api/audit/internal/agent-transcripts";

    public const int RetentionDays = 90;
    public const int MaxKey = 200;
    public const int MaxSessionId = 100;
    public const int MaxCwd = 500;
    public const int MaxBranch = 200;
    public const int MaxSummary = 4000;
    public const int MaxGzipBytes = 6 * 1024 * 1024;
    public const int MaxBodyBytes = 9 * 1024 * 1024;

    public static readonly IReadOnlySet<string> Kinds = new HashSet<string>(StringComparer.Ordinal) { "task", "chat", "meeting" };

    public static string? Validate(AgentTranscriptUpload? u, out byte[] gzip)
    {
        gzip = [];
        if (u is null) return "Thiếu nội dung";
        if (string.IsNullOrWhiteSpace(u.Key) || u.Key.Trim().Length > MaxKey) return $"key: bắt buộc, tối đa {MaxKey} ký tự";
        if (u.Kind is null || !Kinds.Contains(u.Kind)) return "kind: phải là task, chat hoặc meeting";
        if (string.IsNullOrWhiteSpace(u.SessionId) || u.SessionId.Trim().Length > MaxSessionId) return $"sessionId: bắt buộc, tối đa {MaxSessionId} ký tự";
        if (u.Cwd is { Length: > MaxCwd }) return $"cwd: tối đa {MaxCwd} ký tự";
        if (u.Branch is { Length: > MaxBranch }) return $"branch: tối đa {MaxBranch} ký tự";
        if (u.Summary is { Length: > MaxSummary }) return $"summary: tối đa {MaxSummary} ký tự";
        if (string.IsNullOrEmpty(u.ContentBase64)) return "contentBase64: bắt buộc (transcript .jsonl đã gzip, base64)";
        try { gzip = Convert.FromBase64String(u.ContentBase64); }
        catch (FormatException) { return "contentBase64: không phải base64"; }
        if (gzip.Length > MaxGzipBytes) return $"Transcript tối đa {MaxGzipBytes / 1024 / 1024} MB sau khi nén";
        if (gzip.Length < 2 || gzip[0] != 0x1f || gzip[1] != 0x8b) return "contentBase64: phải là dữ liệu gzip";
        return null;
    }
}

public sealed record AgentTranscriptUpload(string? Key, string? Kind, string? SessionId, string? Cwd, string? Branch, string? Summary, string? ContentBase64);

public sealed record AgentTranscriptBatch(Guid UserId, AgentTranscriptUpload? Upload);

public sealed record AgentTranscriptDto(string Key, string Kind, string SessionId, string? Cwd, string? Branch, string? Summary, string Sha256,
    long SizeBytes, DateTimeOffset UpdatedAt, DateTimeOffset ExpiresAt, string? ContentBase64);
