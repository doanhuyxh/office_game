using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;
using System.Text.Json.Nodes;
using Microsoft.AspNetCore.WebUtilities;
using Microsoft.Extensions.Logging.Abstractions;
using ModelContextProtocol;
using OfficeHub.BuildingBlocks.Auth;

namespace OfficeHub.Mcp.Infrastructure;

public sealed class McpSettings
{
    public const string Section = "Mcp";
    /// <summary>Địa chỉ nội bộ của OfficeHub.Api (dev: http://localhost:5080, Docker: http://api:8080).</summary>
    public string ApiBaseUrl { get; set; } = "http://localhost:5080";
    /// <summary>Kết quả kiểm tra token được nhớ bao lâu (giây) trước khi hỏi lại Api.</summary>
    public int TokenCacheSeconds { get; set; } = 30;
    /// <summary>Địa chỉ nội bộ của OfficeHub.Realtime để báo bot online trong văn phòng 3D (dev: http://localhost:5090, Docker: http://realtime:8080).</summary>
    public string RealtimeBaseUrl { get; set; } = "http://localhost:5090";
}

/// <summary>
/// Gọi REST /api/* của OfficeHub.Api bằng CHÍNH token của người dùng → mọi kiểm tra quyền, phân cấp quản lý,
/// danh sách route cho phép (AccessTokenAuth.IsAllowed) do Api quyết định. MCP chỉ là lớp chuyển đổi.
/// Lỗi từ Api (ProblemDetails / ValidationProblem) → McpException với thông điệp tiếng Việt để AI đọc lại cho người dùng.
/// Api tạm không phản hồi → thử lại + ghi log lỗi gốc (<see cref="ApiRetry"/>, TEST-281).
/// </summary>
public sealed class OfficeHubApi(HttpClient http, IHttpContextAccessor ctx, ILogger<OfficeHubApi>? log = null)
{
    /// <summary>Thời gian chờ giữa các lần thử lại khi Api không phản hồi (test đặt 0).</summary>
    internal IReadOnlyList<TimeSpan> RetryDelays { get; init; } = ApiRetry.DefaultDelays;

    public const string HttpClientName = "officehub-api";
    /// <summary>Tool MCP đang chạy (đặt bởi call-tool filter trong Program.cs) → header X-Mcp-Tool cho audit log của Api.</summary>
    public static readonly AsyncLocal<string?> CurrentTool = new();
    /// <summary>
    /// JSON của kết quả tool (<c>ToolHelpers.Out</c>) + body gửi Api. TEST-256: giữ nguyên chữ có dấu (không escape thành \uXXXX — tiếng Việt dài gấp 3–5 lần,
    /// tốn token agent). An toàn vì đây là JSON cho LLM / Api đọc, không nhúng vào HTML / script.
    /// </summary>
    public static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web)
    {
        WriteIndented = false,
        Encoder = System.Text.Encodings.Web.JavaScriptEncoder.UnsafeRelaxedJsonEscaping,
    };

    public Task<JsonNode?> GetAsync(string path, CancellationToken ct) => SendAsync(HttpMethod.Get, path, null, ct);

    public Task<JsonNode?> PostAsync(string path, object? body, CancellationToken ct) => SendAsync(HttpMethod.Post, path, body ?? new { }, ct);

    public Task<JsonNode?> PutAsync(string path, object? body, CancellationToken ct) => SendAsync(HttpMethod.Put, path, body ?? new { }, ct);

    public Task<JsonNode?> DeleteAsync(string path, CancellationToken ct) => SendAsync(HttpMethod.Delete, path, null, ct);

    /// <summary>GET nhưng 404 → null (ví dụ admin không có hồ sơ nhân viên).</summary>
    public async Task<JsonNode?> GetOrNullAsync(string path, CancellationToken ct)
    {
        try { return await GetAsync(path, ct); }
        catch (ApiException e) when (e.Status is HttpStatusCode.NotFound) { return null; }
    }

    /// <summary>GET nội dung nhị phân (vd ảnh thu nhỏ — TEST-151): trả byte + Content-Type; lỗi như <see cref="GetAsync"/>.</summary>
    public async Task<(byte[] Data, string ContentType)> GetBytesAsync(string path, CancellationToken ct)
    {
        using var res = await SendRawAsync(() => NewRequest(HttpMethod.Get, path, null), ct);
        if (!res.IsSuccessStatusCode) throw new ApiException(res.StatusCode, ProblemMessage(res.StatusCode, await res.Content.ReadAsStringAsync(ct)));
        return (await res.Content.ReadAsByteArrayAsync(ct), res.Content.Headers.ContentType?.MediaType ?? "application/octet-stream");
    }

    private async Task<JsonNode?> SendAsync(HttpMethod method, string path, object? body, CancellationToken ct)
    {
        using var res = await SendRawAsync(() => NewRequest(method, path, body), ct);
        var text = await res.Content.ReadAsStringAsync(ct);
        if (res.IsSuccessStatusCode) return string.IsNullOrWhiteSpace(text) ? null : JsonNode.Parse(text);
        throw new ApiException(res.StatusCode, ProblemMessage(res.StatusCode, text));
    }

    private HttpRequestMessage NewRequest(HttpMethod method, string path, object? body)
    {
        var http0 = ctx.HttpContext ?? throw new McpException("Không xác định được người dùng");
        var req = new HttpRequestMessage(method, path);
        req.Headers.Authorization = AuthenticationHeaderValue.Parse(http0.Request.Headers.Authorization.ToString());
        // IP của client AI (để Api ghi vào sự kiện chấm công). Chấm công qua MCP luôn tính "từ xa", IP chỉ để tra cứu.
        if (http0.Connection.RemoteIpAddress is { } ip) req.Headers.TryAddWithoutValidation("X-Forwarded-For", ip.ToString());
        if (CurrentTool.Value is { } tool) req.Headers.TryAddWithoutValidation(AccessTokenAuth.ToolHeader, tool);
        req.Headers.TryAddWithoutValidation("User-Agent", WrapUserAgent(http0.Request.Headers.UserAgent.ToString()));
        if (body is not null) req.Content = JsonContent.Create(body, options: Json);
        return req;
    }

    private async Task<HttpResponseMessage> SendRawAsync(Func<HttpRequestMessage> newRequest, CancellationToken ct)
    {
        try { return await ApiRetry.SendAsync(http, newRequest, log ?? (ILogger)NullLogger.Instance, ct, RetryDelays); }
        catch (ApiUnavailableException e)
        {
            throw new McpException(e.MayHaveApplied ? ApiRetry.WriteMayHaveAppliedMessage : ApiRetry.UnavailableMessage);
        }
    }

    internal static string ProblemMessage(HttpStatusCode status, string body)
    {
        var parts = new List<string>();
        try
        {
            if (JsonNode.Parse(body) is JsonObject o)
            {
                if (o["errors"] is JsonObject errors)
                    foreach (var (field, msgs) in errors)
                        if (msgs is JsonArray arr) parts.AddRange(arr.Select(m => $"{field}: {m}"));
                if (parts.Count == 0 && o["detail"]?.GetValue<string>() is { Length: > 0 } d) parts.Add(d);
                // Tiêu đề chỉ là tên mã HTTP ("Too Many Requests" của bộ giới hạn tần suất…) → dùng câu tiếng Việt bên dưới (TEST-155)
                if (parts.Count == 0 && o["title"]?.GetValue<string>() is { Length: > 0 } t
                    && !string.Equals(t, ReasonPhrases.GetReasonPhrase((int)status), StringComparison.OrdinalIgnoreCase)) parts.Add(t);
            }
        }
        catch (JsonException) { /* body không phải JSON */ }

        if (parts.Count > 0) return string.Join("; ", parts);
        return status switch
        {
            HttpStatusCode.Unauthorized => "Token không hợp lệ hoặc đã bị thu hồi. Tạo token mới ở trang Kết nối AI.",
            HttpStatusCode.Forbidden => "Bạn không có quyền thực hiện thao tác này.",
            HttpStatusCode.NotFound => "Không tìm thấy dữ liệu.",
            HttpStatusCode.TooManyRequests => "Gọi quá nhiều lần trong thời gian ngắn (giới hạn số request / phút của token AI) — đợi khoảng 1 phút rồi thử lại.",
            _ => $"OfficeHub trả lỗi {(int)status}.",
        };
    }

    private static string Truncate(string s, int max) => s.Length <= max ? s : s[..max];

    /// <summary>UA gửi Api: <c>OfficeHub.Mcp (&lt;UA gốc của client AI&gt;)</c> — Api bóc lại bằng <c>UserAgents.Original</c> (nhật ký AI, thiết bị của grant, TEST-290).</summary>
    internal static string WrapUserAgent(string clientUserAgent) => $"OfficeHub.Mcp ({Truncate(clientUserAgent, 200)})";
}

public sealed class ApiException(HttpStatusCode status, string message) : McpException(message)
{
    public HttpStatusCode Status { get; } = status;
}
