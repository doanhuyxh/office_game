using Microsoft.Extensions.Caching.Hybrid;
using Microsoft.Extensions.DependencyInjection;

namespace OfficeHub.BuildingBlocks.Caching;

public static class CachingExtensions
{
    public static readonly TimeSpan DefaultExpiration = TimeSpan.FromMinutes(1);

    public static IServiceCollection AddOfficeHubCache(this IServiceCollection services)
    {
        if (services.Any(d => d.ServiceType == typeof(OfficeHubCacheMarker))) return services;
        services.AddSingleton<OfficeHubCacheMarker>();
        services.AddHybridCache(o =>
        {
            o.DefaultEntryOptions = new HybridCacheEntryOptions
            {
                Expiration = DefaultExpiration,
                LocalCacheExpiration = DefaultExpiration,
                Flags = HybridCacheEntryFlags.DisableDistributedCache,
            };
        });
        return services;
    }

    private sealed class OfficeHubCacheMarker;
}
