using System.Security.Claims;
using System.Threading.RateLimiting;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Options;
using OfficeHub.BuildingBlocks.Auth;

namespace OfficeHub.Modules.Identity.Infrastructure;

public static class RateLimits
{
    public const string Auth = "auth";
    public const string OAuth = "oauth";
    public const int CookieRequestsPerMinute = 600;

    public static IServiceCollection AddAuthRateLimits(this IServiceCollection services)
    {
        services.AddOptions<RateLimiterOptions>().Configure<IOptionsMonitor<AccessTokenSettings>>((o, tokens) =>
        {
            o.RejectionStatusCode = StatusCodes.Status429TooManyRequests;
            o.AddPolicy(Auth, ctx => RateLimitPartition.GetFixedWindowLimiter(
                $"{ctx.Connection.RemoteIpAddress}|{ctx.Request.Path}",
                _ => new FixedWindowRateLimiterOptions { PermitLimit = 30, Window = TimeSpan.FromMinutes(1) }));
            o.AddPolicy(OAuth, ctx => RateLimitPartition.GetFixedWindowLimiter(
                $"{ctx.Connection.RemoteIpAddress}|{ctx.Request.Path}",
                _ => new FixedWindowRateLimiterOptions { PermitLimit = 30, Window = TimeSpan.FromMinutes(1) }));

            o.GlobalLimiter = PartitionedRateLimiter.Create<HttpContext, string>(ctx =>
                ctx.User.IsAccessToken() && ctx.User.FindFirstValue(AccessTokenAuth.TokenIdClaim) is { } tokenId
                    ? RateLimitPartition.GetFixedWindowLimiter("tok:" + tokenId, _ => new FixedWindowRateLimiterOptions
                    {
                        PermitLimit = tokens.CurrentValue.RequestsPerMinute,
                        Window = TimeSpan.FromMinutes(1),
                    })
                    : ctx.User.GetUserId() is { } userId
                        ? RateLimitPartition.GetFixedWindowLimiter("usr:" + userId, _ => new FixedWindowRateLimiterOptions
                        {
                            PermitLimit = CookieRequestsPerMinute,
                            Window = TimeSpan.FromMinutes(1),
                        })
                        : RateLimitPartition.GetNoLimiter("none"));
        });
        services.AddRateLimiter(_ => { });
        return services;
    }
}
