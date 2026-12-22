using System.Collections.Concurrent;
using System.ComponentModel;
using System.Diagnostics;
using Microsoft.Extensions.Caching.Hybrid;

namespace OfficeHub.BuildingBlocks.Caching;

// Sealed + ImmutableObjectAttribute → HybridCache giữ nguyên đối tượng trong RAM, không serialize mỗi lần đọc
[ImmutableObject(true)]
public sealed record CatalogSnapshot<T>(T Value, long LoadedAt) where T : class;

public sealed class CatalogCache(HybridCache cache)
{
    public static readonly TimeSpan Ttl = TimeSpan.FromMinutes(5);
    private const int MaxAttempts = 3;
    private static readonly long PruneAfter = (long)(Ttl.TotalSeconds * 2 * Stopwatch.Frequency);
    private const int PruneThreshold = 4096;

    private readonly ConcurrentDictionary<string, long> _invalidatedAt = new();

    public static long Now() => Stopwatch.GetTimestamp();

    public async ValueTask<T> GetAsync<T>(string key, string tag, Func<CancellationToken, Task<T>> load, CancellationToken ct = default)
        where T : class
    {
        var options = new HybridCacheEntryOptions
        {
            Expiration = Ttl,
            LocalCacheExpiration = Ttl,
            Flags = HybridCacheEntryFlags.DisableDistributedCache,
        };
        for (var i = 0; i < MaxAttempts; i++)
        {
            var snap = await cache.GetOrCreateAsync(key, load, static async (l, c) =>
            {
                var at = Now();
                return new CatalogSnapshot<T>(await l(c), at);
            }, options, [tag], ct);
            if (!IsStale(snap.LoadedAt, tag)) return snap.Value;
            await cache.RemoveAsync(key, CancellationToken.None);
        }
        return await load(ct);
    }

    public async ValueTask InvalidateAsync(IReadOnlyCollection<string> tags)
    {
        if (tags.Count == 0) return;
        var now = Now();
        foreach (var tag in tags) _invalidatedAt[tag] = now;
        if (_invalidatedAt.Count > PruneThreshold) Prune(now);
        await cache.RemoveByTagAsync(tags, CancellationToken.None);
    }

    private bool IsStale(long loadedAt, string tag) => _invalidatedAt.TryGetValue(tag, out var at) && loadedAt <= at;

    private void Prune(long now)
    {
        foreach (var (tag, at) in _invalidatedAt)
            if (now - at > PruneAfter) _invalidatedAt.TryRemove(new KeyValuePair<string, long>(tag, at));
    }
}
