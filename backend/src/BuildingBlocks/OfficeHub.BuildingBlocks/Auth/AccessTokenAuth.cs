using System.Security.Claims;
using Microsoft.AspNetCore.Http;

namespace OfficeHub.BuildingBlocks.Auth;

public sealed record AccessTokenCaller(Guid UserId, Guid TokenId, string ClientName, bool ViaOAuth);

public sealed class AccessTokenSettings
{
    public const string Section = "AccessTokens";
    public bool Enabled { get; set; } = true;
    [System.ComponentModel.DataAnnotations.Range(10, 10000)] public int RequestsPerMinute { get; set; } = 120;
}

public static class AccessTokenAuth
{
    public const string Scheme = "AccessToken";
    public const string SelectorScheme = "OfficeHub";
    public const string TokenPrefix = "ohk_";
    public const string TokenIdClaim = "access_token_id";
    public const string ToolHeader = "X-Mcp-Tool";
    public const string CallerItemKey = "officehub.access_token.caller";

    public static bool IsAccessToken(this ClaimsPrincipal user) => user.Identity?.AuthenticationType == Scheme;

    public static bool HasBearerToken(string? authorizationHeader) =>
        authorizationHeader is not null && authorizationHeader.StartsWith("Bearer " + TokenPrefix, StringComparison.Ordinal);

    private static readonly (string Method, string Path)[] Allowed =
    [
        ("GET", "/api/auth/me"),
        ("GET", "/api/org/departments"),
        ("GET", "/api/org/positions"),
        ("GET", "/api/attendance/today"),
        ("POST", "/api/attendance/check"),
        ("GET", "/api/attendance/my"),
        ("GET", "/api/attendance/board"),
        ("GET", "/api/attendance/report"),
        ("GET", "/api/attendance/employees/"),
        ("GET", "/api/attendance/shifts"),
        ("GET", "/api/attendance/holidays"),
        ("GET", "/api/attendance/overtime"),
        ("POST", "/api/attendance/overtime"),
        ("GET", "/api/attendance/corrections/my"),
        ("GET", "/api/attendance/corrections/pending"),
        ("POST", "/api/attendance/corrections"),
        ("GET", "/api/leave/types"),
        ("GET", "/api/leave/balance"),
        ("GET", "/api/leave/preview"),
        ("GET", "/api/leave/requests"),
        ("POST", "/api/leave/requests"),
        ("GET", "/api/approval/"),
        ("POST", "/api/approval/"),
        ("GET", "/api/meetings/rooms"),
        ("GET", "/api/meetings/bookings"),
        ("GET", "/api/meetings/sessions"),
        ("POST", "/api/meetings/bookings"),
        ("DELETE", "/api/meetings/bookings/"),
        ("GET", "/api/news/feed"),
        ("GET", "/api/news/posts/"),
        ("GET", "/api/assets/my"),
        ("GET", "/api/assets/employees/"),
        ("GET", "/api/notifications"),
        ("POST", "/api/notifications/"),
    ];

    private const string Id = "[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}";
    private static readonly (string Method, System.Text.RegularExpressions.Regex Path)[] AllowedExact =
    [
        ("GET", Exact("/api/projects/?")),
        ("GET", Exact($"/api/projects/{Id}")),
        ("GET", Exact($"/api/projects/{Id}/(tasks|effort|columns)")),
        ("GET", Exact("/api/projects/tasks/mine")),
        ("GET", Exact($"/api/projects/tasks/{Id}(/comments)?")),
        ("PUT", Exact($"/api/projects/tasks/{Id}")),
        ("POST", Exact($"/api/projects/{Id}/tasks")),
        ("POST", Exact($"/api/projects/tasks/{Id}/(move|comments)")),
        ("POST", Exact($"/api/projects/tasks/{Id}/uploads")),
        ("GET", Exact($"/api/projects/comment-attachments/{Id}(/preview)?")),
        ("PUT", Exact($"/api/projects/tasks/{Id}/dependencies")),
        ("POST", Exact($"/api/projects/tasks/{Id}/followers/{Id}")),
        ("DELETE", Exact($"/api/projects/tasks/{Id}/followers/{Id}")),
        ("PUT", Exact($"/api/projects/{Id}/(guide|description)")),
        ("GET", Exact($"/api/projects/{Id}/wiki(/search)?/?")),
        ("GET", Exact($"/api/projects/{Id}/wiki/pages/{Id}")),
        ("POST", Exact($"/api/projects/{Id}/wiki/pages")),
        ("PUT", Exact($"/api/projects/{Id}/wiki/pages/{Id}")),
        ("POST", Exact($"/api/projects/{Id}/wiki/pages/{Id}/append")),
        ("PUT", Exact($"/api/projects/{Id}/wiki/pages/{Id}/move")),
        ("POST", Exact($"/api/meetings/sessions/{Id}/(pass|assign)")),
        ("POST", Exact("/api/org/departments/?")),
        ("PUT", Exact($"/api/org/departments/{Id}")),
        ("DELETE", Exact($"/api/org/departments/{Id}")),
        ("PUT", Exact($"/api/org/(departments|positions)/{Id}/guide")),
        ("POST", Exact("/api/news/posts/?")),
        ("GET", Exact("/api/documents/(spaces|folders|assets|recent)")),
        ("GET", Exact($"/api/documents/assets/{Id}(/file)?")),
        ("POST", Exact($"/api/documents/assets/(text|{Id}/submit)")),
        ("POST", Exact("/api/documents/(uploads|assets|folders/ensure)")),
        ("GET", Exact("/api/chat/(conversations|unread-count)")),
        ("GET", Exact($"/api/chat/conversations/(office|{Id})/messages")),
        ("POST", Exact($"/api/chat/conversations/(office|{Id})/(messages|read)")),
        ("POST", Exact("/api/chat/uploads")),
        ("GET", Exact($"/api/chat/uploads/{Id}/screen")),
        ("DELETE", Exact($"/api/chat/uploads/{Id}")),
        ("GET", Exact($"/api/chat/attachments/{Id}(/preview)?")),
        ("GET", Exact("/api/sales/(customers|opportunities|quotes|contracts|receivables|activities/upcoming)/?")),
        ("GET", Exact($"/api/sales/(customers|quotes|contracts)/{Id}")),
        ("GET", Exact("/api/finance/(overview|accounts|lines|categories|lock|entries|expenses)/?")),
        ("GET", Exact("/api/org/employees/?")),
        ("GET", Exact("/api/org/employees/me(/role)?")),
        ("GET", Exact($"/api/org/employees/{Id}/summary")),
        ("GET", Exact($"/api/leave/employees/{Id}/balance")),
    ];

    private static System.Text.RegularExpressions.Regex Exact(string pattern) =>
        new($@"\A{pattern}\z",System.Text.RegularExpressions.RegexOptions.IgnoreCase | System.Text.RegularExpressions.RegexOptions.CultureInvariant
                            | System.Text.RegularExpressions.RegexOptions.Compiled);

    public static bool IsAllowed(string method, string? path)
    {
        if (string.IsNullOrEmpty(path)) return false;
        if (path.Contains("..", StringComparison.Ordinal)) return false;
        if (!HttpMethods.IsGet(method) && path.StartsWith("/api/approval/delegations", StringComparison.OrdinalIgnoreCase)) return false;
        foreach (var (m, p) in Allowed)
        {
            if (!string.Equals(m, method, StringComparison.OrdinalIgnoreCase)) continue;
            if (!path.StartsWith(p, StringComparison.OrdinalIgnoreCase)) continue;
            if (p.EndsWith('/') || path.Length == p.Length || path[p.Length] == '/') return true;
        }
        foreach (var (m, re) in AllowedExact)
            if (string.Equals(m, method, StringComparison.OrdinalIgnoreCase) && re.IsMatch(path)) return true;
        return false;
    }
}
