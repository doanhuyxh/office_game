using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Npgsql;
using NpgsqlTypes;
using OfficeHub.Modules.Notification.Domain;

namespace OfficeHub.Modules.Notification.Infrastructure;

internal sealed class NotificationMigrator(IServiceProvider sp, IConfiguration config) : IHostedService
{
    internal const string TargetsMigration = "20261126024810_NotificationTargets";
    internal const string DropLinkMigration = "20261126031105_NotificationDropLink";

    public async Task StartAsync(CancellationToken ct)
    {
        if (!config.GetValue("Database:MigrateOnStartup", true)) return;
        using var scope = sp.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<NotificationDbContext>();
        await MigrateAsync(db, ct);
    }

    internal static async Task MigrateAsync(NotificationDbContext db, CancellationToken ct)
    {
        var pending = (await db.Database.GetPendingMigrationsAsync(ct)).ToList();
        if (pending.Contains(DropLinkMigration))
        {
            await db.GetService<IMigrator>().MigrateAsync(TargetsMigration, cancellationToken: ct);
            await BackfillTargetsAsync(db, ct);
        }
        await db.Database.MigrateAsync(ct);
    }

    private sealed record LegacyRow(Guid Id, string? Link);

    internal static async Task<int> BackfillTargetsAsync(NotificationDbContext db, CancellationToken ct)
    {
        var total = 0;
        while (true)
        {
            var batch = await db.Database.SqlQueryRaw<LegacyRow>(
                """SELECT "Id", "Link" FROM notifications.notifications WHERE "TargetType" IS NULL ORDER BY "Id" LIMIT 1000""").ToListAsync(ct);
            if (batch.Count == 0) return total;
            foreach (var n in batch)
            {
                var t = NotificationTargets.FromLink(n.Link);
                await db.Database.ExecuteSqlRawAsync(
                    """UPDATE notifications.notifications SET "TargetType" = @type, "TargetId" = @id, "TargetParams" = @params WHERE "Id" = @row""",
                    [
                        new NpgsqlParameter("type", NpgsqlDbType.Varchar) { Value = t.Type },
                        new NpgsqlParameter("id", NpgsqlDbType.Uuid) { Value = (object?)t.Id ?? DBNull.Value },
                        new NpgsqlParameter("params", NpgsqlDbType.Jsonb) { Value = (object?)NotificationTargets.ParamsJson(t) ?? DBNull.Value },
                        new NpgsqlParameter("row", NpgsqlDbType.Uuid) { Value = n.Id },
                    ], ct);
            }
            total += batch.Count;
        }
    }

    public Task StopAsync(CancellationToken ct) => Task.CompletedTask;
}
