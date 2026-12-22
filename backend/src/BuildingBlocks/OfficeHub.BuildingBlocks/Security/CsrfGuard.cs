using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Cors.Infrastructure;
using Microsoft.AspNetCore.Http;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.Logging;

namespace OfficeHub.BuildingBlocks.Security;

public static class CsrfGuard
{
    public enum Verdict { Allow, Block }

    public static Verdict Decide(string? secFetchSite, string? origin, string? referer, IReadOnlyCollection<string> allowedOrigins)
    {
        if (!string.IsNullOrWhiteSpace(secFetchSite))
            return secFetchSite.Trim().ToLowerInvariant() is "same-origin" or "none" ? Verdict.Allow : Verdict.Block;
        if (!string.IsNullOrWhiteSpace(origin))
            return IsAllowed(origin.Trim(), allowedOrigins) ? Verdict.Allow : Verdict.Block;
        if (!string.IsNullOrWhiteSpace(referer))
            return Uri.TryCreate(referer.Trim(), UriKind.Absolute, out var r) && IsAllowed(r.GetLeftPart(UriPartial.Authority), allowedOrigins)
                ? Verdict.Allow : Verdict.Block;
        return Verdict.Allow;
    }

    private static bool IsAllowed(string origin, IReadOnlyCollection<string> allowed) =>
        Uri.TryCreate(origin, UriKind.Absolute, out var u) && allowed.Contains(u.GetLeftPart(UriPartial.Authority), StringComparer.OrdinalIgnoreCase);

    public static IApplicationBuilder UseCsrfGuard(this IApplicationBuilder app)
    {
        var cfg = app.ApplicationServices.GetService(typeof(IConfiguration)) as IConfiguration;
        var baseOrigin = Uri.TryCreate(cfg?["App:BaseUrl"], UriKind.Absolute, out var b) ? b.GetLeftPart(UriPartial.Authority) : null;
        var logger = (app.ApplicationServices.GetService(typeof(ILoggerFactory)) as ILoggerFactory)?.CreateLogger(typeof(CsrfGuard).FullName!);

        return app.Use(async (ctx, next) =>
        {
            var req = ctx.Request;
            var unsafeMethod = !(HttpMethods.IsGet(req.Method) || HttpMethods.IsHead(req.Method) || HttpMethods.IsOptions(req.Method) || HttpMethods.IsTrace(req.Method));
            if ((unsafeMethod || ctx.WebSockets.IsWebSocketRequest)
                && !req.Headers.ContainsKey("Authorization")
                && ctx.GetEndpoint()?.Metadata.GetMetadata<ICorsMetadata>() is null)
            {
                var allowed = new List<string>(2) { $"{req.Scheme}://{req.Host}" };
                if (baseOrigin is not null) allowed.Add(baseOrigin);
                var verdict = Decide(req.Headers["Sec-Fetch-Site"], req.Headers.Origin, req.Headers.Referer, allowed);
                if (verdict == Verdict.Block)
                {
                    logger?.LogWarning("Chặn request khác nguồn {Method} {Path} (Sec-Fetch-Site={Site}, Origin={Origin})",
                        req.Method, req.Path, req.Headers["Sec-Fetch-Site"].ToString(), req.Headers.Origin.ToString());
                    ctx.Response.StatusCode = StatusCodes.Status403Forbidden;
                    await Results.Problem(statusCode: 403, title: "csrf", detail: "Yêu cầu bị chặn vì không đến từ trang OfficeHub").ExecuteAsync(ctx);
                    return;
                }
            }
            await next();
        });
    }
}
