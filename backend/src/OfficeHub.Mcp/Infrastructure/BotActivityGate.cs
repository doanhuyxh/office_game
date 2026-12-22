using System.Runtime.CompilerServices;
using System.Security.Cryptography;
using System.Text;
using Microsoft.Extensions.Caching.Memory;
using OfficeHub.BuildingBlocks.Office;

namespace OfficeHub.Mcp.Infrastructure;

public static class BotActivityGate
{
    public static string? Validate(IReadOnlyList<BotActivityEvent>? events)
    {
        if (events is not { Count: > 0 }) return "Thiếu events";
        if (events.Count > BotActivityFeedRoute.MaxEvents)
            return $"Tối đa {BotActivityFeedRoute.MaxEvents} sự kiện / lần — chia nhỏ lô";
        for (var i = 0; i < events.Count; i++)
        {
            var e = events[i];
            if (e is null) return $"events[{i}]: sự kiện rỗng";
            if (e.Kind is null || !BotActivityFeedRoute.Kinds.Contains(e.Kind))
                return $"events[{i}]: kind không hợp lệ (cho phép: {string.Join(", ", BotActivityFeedRoute.Kinds)})";
            if (string.IsNullOrWhiteSpace(e.Id)) return $"events[{i}]: thiếu id";
        }
        return null;
    }

    public static bool Allow(IMemoryCache cache, string authorization, long unixSecond)
    {
        var key = "act:" + Convert.ToHexStringLower(SHA256.HashData(Encoding.UTF8.GetBytes(authorization))) + ":" + unixSecond;
        var count = cache.GetOrCreate(key, e =>
        {
            e.AbsoluteExpirationRelativeToNow = TimeSpan.FromSeconds(2);
            return new StrongBox<int>(0);
        })!;
        return Interlocked.Increment(ref count.Value) <= BotActivityFeedRoute.McpMaxCallsPerSecond;
    }
}
