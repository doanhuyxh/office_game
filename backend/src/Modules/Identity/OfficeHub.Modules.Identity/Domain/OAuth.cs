namespace OfficeHub.Modules.Identity.Domain;

public sealed class OAuthClient
{
    public Guid Id { get; set; } = Guid.CreateVersion7();
    public string ClientId { get; set; } = "";
    public string Name { get; set; } = "";
    public List<string> RedirectUris { get; set; } = [];
    public DateTimeOffset CreatedAt { get; set; }
    public DateTimeOffset? LastUsedAt { get; set; }
}

public sealed class OAuthCode
{
    public Guid Id { get; set; } = Guid.CreateVersion7();
    public string CodeHash { get; set; } = "";
    public Guid ClientId { get; set; }
    public Guid UserId { get; set; }
    public string RedirectUri { get; set; } = "";
    public string CodeChallenge { get; set; } = "";
    public string? Scope { get; set; }
    public string? Resource { get; set; }
    public DateTimeOffset ExpiresAt { get; set; }
    public DateTimeOffset? ConsumedAt { get; set; }
    public Guid? GrantId { get; set; }
    public string? Ip { get; set; }
    public string? UserAgent { get; set; }
}

public sealed class OAuthGrant
{
    public Guid Id { get; set; } = Guid.CreateVersion7();
    public Guid UserId { get; set; }
    public Guid ClientId { get; set; }
    public string ClientName { get; set; } = "";
    public string? Scope { get; set; }
    public DateTimeOffset CreatedAt { get; set; }
    public DateTimeOffset? LastUsedAt { get; set; }
    public DateTimeOffset? RevokedAt { get; set; }
    public string RefreshHash { get; set; } = "";
    public string? PreviousRefreshHash { get; set; }
    public DateTimeOffset RefreshExpiresAt { get; set; }
    // Claude web gọi /token từ máy chủ Anthropic → IP + UA lấy lúc bấm "Cho phép"
    public string? CreatedIp { get; set; }
    public string? CreatedUserAgent { get; set; }
    public string? LastIp { get; set; }
    public string? LastUserAgent { get; set; }

    public bool IsActive(DateTimeOffset now) => RevokedAt is null && RefreshExpiresAt > now;
}
