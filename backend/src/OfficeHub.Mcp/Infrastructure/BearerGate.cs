using System.Security.Cryptography;
using System.Text;
using Microsoft.Extensions.Caching.Memory;
using Microsoft.Extensions.Options;
using OfficeHub.BuildingBlocks.Auth;
using OfficeHub.BuildingBlocks.Configuration;

namespace OfficeHub.Mcp.Infrastructure;

public sealed class BearerGate(RequestDelegate next, IHttpClientFactory http, IMemoryCache cache, IOptions<McpSettings> options,
    IOptions<AppSettings> app, ILogger<BearerGate> log)
{
    public async Task InvokeAsync(HttpContext ctx)
    {
        var header = ctx.Request.Headers.Authorization.ToString();
        if (!AccessTokenAuth.HasBearerToken(header))
        {
            await Reject(ctx, "Chưa đăng nhập. Kết nối bằng OAuth hoặc gửi token tạo ở trang Kết nối AI qua header Authorization: Bearer <token>.");
            return;
        }

        var key = "tok:" + Convert.ToHexStringLower(SHA256.HashData(Encoding.UTF8.GetBytes(header)));
        if (!cache.TryGetValue(key, out bool valid))
        {
            if (await CheckAsync(header, ctx.Connection.RemoteIpAddress?.ToString(), ctx.Request.Headers.UserAgent.ToString(), ctx.RequestAborted) is not { } checkedValid)
            {
                ctx.Response.StatusCode = StatusCodes.Status503ServiceUnavailable;
                ctx.Response.Headers.RetryAfter = ApiRetry.RetryAfterSeconds.ToString();
                await ctx.Response.WriteAsJsonAsync(new { status = 503, detail = ApiRetry.UnavailableMessage },
                    options: null, contentType: "application/problem+json");
                return;
            }
            valid = checkedValid;
            cache.Set(key, valid, TimeSpan.FromSeconds(Math.Max(1, options.Value.TokenCacheSeconds)));
        }
        if (!valid)
        {
            await Reject(ctx, "Token không hợp lệ, đã hết hạn hoặc đã bị thu hồi.");
            return;
        }
        await next(ctx);
    }

    private async Task<bool?> CheckAsync(string header, string? clientIp, string clientUserAgent, CancellationToken ct)
    {
        HttpRequestMessage NewRequest()
        {
            var req = new HttpRequestMessage(HttpMethod.Get, "/api/auth/me");
            req.Headers.TryAddWithoutValidation("Authorization", header);
            if (clientIp is not null) req.Headers.TryAddWithoutValidation("X-Forwarded-For", clientIp);
            req.Headers.TryAddWithoutValidation("User-Agent", OfficeHubApi.WrapUserAgent(clientUserAgent));
            return req;
        }
        try
        {
            using var res = await ApiRetry.SendAsync(http.CreateClient(OfficeHubApi.HttpClientName), NewRequest, log, ct);
            if (res.IsSuccessStatusCode) return true;
            if ((int)res.StatusCode is 401 or 403) return false;
            log.LogWarning("Kiểm tra token MCP: Api trả {Status}", (int)res.StatusCode);
            return null;
        }
        catch (ApiUnavailableException)
        {
            return null;
        }
    }

    // RFC 9728: 401 + WWW-Authenticate: Bearer resource_metadata="…" để client OAuth (claude.ai, Cursor, Codex…) tự đọc metadata và đăng ký
    private Task Reject(HttpContext ctx, string detail)
    {
        ctx.Response.StatusCode = StatusCodes.Status401Unauthorized;
        ctx.Response.Headers.WWWAuthenticate =
            $"Bearer resource_metadata=\"{OAuthMetadata.ResourceMetadataUrl(app.Value.BaseUrl)}\", scope=\"{OAuthMetadata.Scope}\"";
        return ctx.Response.WriteAsJsonAsync(new { status = 401, detail }, options: null, contentType: "application/problem+json");
    }
}
