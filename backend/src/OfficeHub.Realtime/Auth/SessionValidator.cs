using System.Text.Json;
using OfficeHub.BuildingBlocks.Auth;

namespace OfficeHub.Realtime.Auth;

public sealed class RealtimeSettings
{
    public const string Section = "Realtime";
    public string ApiBaseUrl { get; set; } = "http://localhost:5080";
    public int SessionCheckSeconds { get; set; } = 30;
}

public enum SessionState { Valid, Invalid, Unknown }

public sealed class SessionValidator(IHttpClientFactory http, ILogger<SessionValidator> log)
{
    public const string HttpClientName = "officehub-api";

    public static string? AuthCookieHeader(string? cookieHeader) =>
        cookieHeader is null ? null
        : string.Join("; ", cookieHeader.Split(';', StringSplitOptions.TrimEntries)
            .Where(c => c.StartsWith(AuthCookie.CookieName, StringComparison.Ordinal))) is { Length: > 0 } s ? s : null;

    public async Task<SessionState> CheckAsync(string? authCookie, CancellationToken ct = default) =>
        (await CheckWithProfileAsync(authCookie, ct)).State;

    public async Task<SessionProfile> CheckWithProfileAsync(string? authCookie, CancellationToken ct = default)
    {
        if (authCookie is null) return new(SessionState.Invalid, null, null);
        try
        {
            using var req = new HttpRequestMessage(HttpMethod.Get, "/api/auth/me");
            req.Headers.Add("Cookie", authCookie);
            using var res = await http.CreateClient(HttpClientName).SendAsync(req, ct);
            if (res.IsSuccessStatusCode)
            {
                var body = await res.Content.ReadAsStringAsync(ct);
                return new(SessionState.Valid, LookFromMe(body), NameFromMe(body));
            }
            if ((int)res.StatusCode is 401 or 403) return new(SessionState.Invalid, null, null);
            log.LogWarning("Kiểm tra phiên: Api trả {Status}", (int)res.StatusCode);
            return new(SessionState.Unknown, null, null);
        }
        catch (Exception ex) when (ex is HttpRequestException or TaskCanceledException)
        {
            log.LogWarning("Kiểm tra phiên: không gọi được Api ({Message})", ex.Message);
            return new(SessionState.Unknown, null, null);
        }
    }

    public const int MaxLookLength = 1024;

    public static string? LookFromMe(string body)
    {
        try
        {
            using var doc = JsonDocument.Parse(body);
            if (!doc.RootElement.TryGetProperty("avatar", out var a) || a.ValueKind != JsonValueKind.Object) return null;
            var raw = a.GetRawText();
            return raw.Length <= MaxLookLength ? raw : null;
        }
        catch (JsonException) { return null; }
    }

    public const int MaxNameLength = 200;

    public static string? NameFromMe(string body)
    {
        try
        {
            using var doc = JsonDocument.Parse(body);
            if (!doc.RootElement.TryGetProperty("fullName", out var n) || n.ValueKind != JsonValueKind.String) return null;
            var name = n.GetString()!.Trim();
            return name.Length == 0 ? null : name.Length > MaxNameLength ? name[..MaxNameLength] : name;
        }
        catch (JsonException) { return null; }
    }
}

public sealed record SessionProfile(SessionState State, string? Look, string? Name);
