using Microsoft.AspNetCore.Http.Features;
using Microsoft.Extensions.Options;
using OfficeHub.BuildingBlocks.Configuration;
using OfficeHub.BuildingBlocks.Office;

namespace OfficeHub.Realtime.Hubs;

// ASP.NET minimal API đọc + giải mã toàn bộ body JSON trước khi vào handler → kiểm khoá và giới hạn body ngay ở middleware
public static class InternalRouteGuard
{
    public const string Prefix = "/rt/internal";
    public const long ScreenMaxBody = 4 * 1024 * 1024;
    public const long ActivityFeedMaxBody = 2 * 1024 * 1024;
    public const long DefaultMaxBody = 64 * 1024;

    public static long MaxBodyFor(string path) =>
        string.Equals(path, BotScreenRoute.Path, StringComparison.OrdinalIgnoreCase) ? ScreenMaxBody
        : string.Equals(path, BotActivityFeedRoute.Path, StringComparison.OrdinalIgnoreCase) ? ActivityFeedMaxBody
        : DefaultMaxBody;

    public static string KeyFor(PathString path, ChatSettings settings) =>
        string.Equals(path.Value?.TrimEnd('/'), OfficePresenceRoute.Path, StringComparison.OrdinalIgnoreCase) ? settings.ApiRealtimeKey : settings.McpRealtimeKey;

    public static IApplicationBuilder UseInternalRouteGuard(this IApplicationBuilder app) => app.Use(async (ctx, next) =>
    {
        if (ctx.Request.Path.StartsWithSegments(Prefix))
        {
            var key = KeyFor(ctx.Request.Path, ctx.RequestServices.GetRequiredService<IOptions<ChatSettings>>().Value);
            if (!BotActivityRoute.KeyMatches(ctx.Request.Headers[BotActivityRoute.KeyHeader].ToString(), key))
            {
                await Results.Problem("Khoá nội bộ không đúng", statusCode: StatusCodes.Status401Unauthorized).ExecuteAsync(ctx);
                return;
            }
            var max = MaxBodyFor(ctx.Request.Path.Value ?? "");
            if (ctx.Request.ContentLength > max)
            {
                await Results.Problem("Yêu cầu quá lớn", statusCode: StatusCodes.Status413PayloadTooLarge).ExecuteAsync(ctx);
                return;
            }
            if (ctx.Features.Get<IHttpMaxRequestBodySizeFeature>() is { IsReadOnly: false } f) f.MaxRequestBodySize = max;
        }
        await next(ctx);
    });
}
