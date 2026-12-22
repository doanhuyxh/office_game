using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using OfficeHub.BuildingBlocks.Auditing;

namespace OfficeHub.BuildingBlocks.Persistence;

public static class DbContextExtensions
{
    public const string ConnectionName = "Default";

    public static IServiceCollection AddModuleDbContext<TContext>(this IServiceCollection services, IConfiguration config, string schema)
        where TContext : DbContext
    {
        var cs = config.GetConnectionString(ConnectionName)
                 ?? throw new InvalidOperationException("Thiếu ConnectionStrings__Default trong .env");
        services.AddHttpContextAccessor();
        services.TryAddSingleton<IChangeAuditSink, NullChangeAuditSink>();
        services.TryAddSingleton<AuditSaveChangesInterceptor>();
        services.TryAddSingleton<DbQueryCountInterceptor>();
        services.AddDbContext<TContext>((sp, o) => o
            .UseNpgsql(cs, npg => npg.MigrationsHistoryTable("__ef_migrations", schema))
            .AddInterceptors(sp.GetRequiredService<AuditSaveChangesInterceptor>(), sp.GetRequiredService<DbQueryCountInterceptor>())
            .UseSnakeCaseNamingConventionIfAvailable());
        return services;
    }

    private static DbContextOptionsBuilder UseSnakeCaseNamingConventionIfAvailable(this DbContextOptionsBuilder b) => b;
}
