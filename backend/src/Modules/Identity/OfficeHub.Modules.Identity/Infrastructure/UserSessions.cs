using System.Security.Claims;
using Microsoft.AspNetCore.Http;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;
using OfficeHub.BuildingBlocks.Auditing;
using OfficeHub.BuildingBlocks.Auth;
using OfficeHub.BuildingBlocks.Configuration;
using OfficeHub.BuildingBlocks.Http;
using OfficeHub.Modules.Identity.Domain;

namespace OfficeHub.Modules.Identity.Infrastructure;

public sealed record SessionClient(string? Ip, string? UserAgent)
{
    public static SessionClient From(HttpContext ctx) =>
        new(ctx.Connection.RemoteIpAddress?.ToString(), UserAgents.Clean(ctx.Request.Headers.UserAgent.ToString()));
}

public static class SessionPrincipal
{
    public static Guid? GetSessionId(this ClaimsPrincipal user) => Guid.TryParse(user.FindFirstValue(ClaimNames.SessionId), out var id) ? id : null;
}

public sealed class UserSessions(OfficeIdentityDbContext db, RuntimeConfig runtime, TimeProvider clock, IChangeAuditSink audit,
    AuthCacheInvalidator cache)
{
    public async Task<SessionStart?> StartAsync(Guid id, Guid userId, string? userName, DateTimeOffset signedInAt, SessionClient client, CancellationToken ct = default)
    {
        List<UserSession> expired, over;
        SessionStart start;
        await using (var tx = db.Database.IsRelational() ? await db.Database.BeginTransactionAsync(ct) : null)
        {
            if (tx is not null)
                await db.Database.ExecuteSqlInterpolatedAsync($"SELECT pg_advisory_xact_lock(hashtext({"identity:sessions:" + userId}))", ct);
            if (await db.UserSessions.AnyAsync(x => x.Id == id, ct)) return null;
            var history = await db.UserSessions.AsNoTracking().Where(x => x.UserId == userId).ToListAsync(ct);
            var row = new UserSession { Id = id, UserId = userId, SignedInAt = signedInAt, LastSeenAt = clock.GetUtcNow() };
            Describe(row, client);
            var device = SessionRules.DeviceKey(row.Browser, row.Os);
            start = new SessionStart(id, row.Browser, row.Os, row.Ip, signedInAt,
                history.Any(x => x.RevokedAt == null && !SessionRules.IsExpired(x, row.LastSeenAt, runtime.Session)),
                history.Any(x => x.EndReason != SessionEndReason.UserRevoked && SessionRules.DeviceKey(x.Browser, x.Os) == device));
            db.UserSessions.Add(row);
            await db.SaveChangesAsync(ct);
            (expired, over) = await TrimAsync(userId, id, ct);
            if (tx is not null) await tx.CommitAsync(ct);
        }
        await cache.InvalidateAsync([.. expired.Concat(over).Select(x => AuthCacheTags.Session(x.Id))], ct);
        foreach (var ended in over) Audit(ended, ("web", userId, userName), id);
        return start;
    }

    public async Task<List<UserSession>> ActiveAsync(Guid userId, CancellationToken ct = default)
    {
        var rows = await db.UserSessions.Where(x => x.UserId == userId && x.RevokedAt == null).ToListAsync(ct);
        var now = clock.GetUtcNow();
        return rows.Where(x => !SessionRules.IsExpired(x, now, runtime.Session)).OrderByDescending(x => x.LastSeenAt).ToList();
    }

    public async Task EndAsync(Guid id, SessionEndReason reason, CancellationToken ct = default)
    {
        var row = await db.UserSessions.FirstOrDefaultAsync(x => x.Id == id && x.RevokedAt == null, ct);
        if (row is null) return;
        End(row, reason);
        await db.SaveChangesAsync(ct);
    }

    public async Task ExpireIfDueAsync(Guid id, CancellationToken ct = default)
    {
        var row = await db.UserSessions.FirstOrDefaultAsync(x => x.Id == id && x.RevokedAt == null, ct);
        if (row is null || !SessionRules.IsExpired(row, clock.GetUtcNow(), runtime.Session)) return;
        End(row, SessionEndReason.Expired);
        await db.SaveChangesAsync(ct);
    }

    public async Task RevokeAllAsync(Guid userId, SessionEndReason reason, Guid? except = null, CancellationToken ct = default)
    {
        var rows = await db.UserSessions.Where(x => x.UserId == userId && x.RevokedAt == null && x.Id != except).ToListAsync(ct);
        if (rows.Count == 0) return;
        foreach (var row in rows) End(row, reason);
        await db.SaveChangesAsync(ct);
    }

    public async Task RevokeByUserAsync(IReadOnlyCollection<UserSession> rows, Guid? fromSessionId, (string Source, Guid? UserId, string? UserName) actor,
        CancellationToken ct = default)
    {
        foreach (var row in rows) End(row, SessionEndReason.UserRevoked);
        await db.SaveChangesAsync(ct);
        foreach (var row in rows) Audit(row, actor, fromSessionId);
    }

    public async Task TouchAsync(Guid id, SessionClient client, CancellationToken ct = default)
    {
        var row = await db.UserSessions.FirstOrDefaultAsync(x => x.Id == id && x.RevokedAt == null, ct);
        if (row is null) return;
        row.LastSeenAt = clock.GetUtcNow();
        if (client.UserAgent is not null) Describe(row, client);
        await db.SaveChangesAsync(ct);
    }

    public async Task SweepAsync(CancellationToken ct = default)
    {
        var now = clock.GetUtcNow();
        var idleSince = now - runtime.Session.Idle - SessionRules.TouchInterval;
        var signedInBefore = runtime.Session.MaxAge is { } max ? now - max : DateTimeOffset.MinValue;
        var expired = await db.UserSessions.Where(x => x.RevokedAt == null && (x.LastSeenAt < idleSince || x.SignedInAt < signedInBefore)).ToListAsync(ct);
        foreach (var row in expired) End(row, SessionEndReason.Expired);
        var purgeBefore = now - SessionRules.Retention;
        db.UserSessions.RemoveRange(await db.UserSessions.Where(x => x.RevokedAt < purgeBefore).ToListAsync(ct));
        await db.SaveChangesAsync(ct);
    }

    private async Task<(List<UserSession> Expired, List<UserSession> Over)> TrimAsync(Guid userId, Guid keep, CancellationToken ct)
    {
        var rows = await db.UserSessions.Where(x => x.UserId == userId && x.RevokedAt == null).ToListAsync(ct);
        var now = clock.GetUtcNow();
        var expired = rows.Where(x => x.Id != keep && SessionRules.IsExpired(x, now, runtime.Session)).ToList();
        foreach (var row in expired) End(row, SessionEndReason.Expired);
        var over = SessionRules.OverLimit(rows.Except(expired), keep, runtime.Session.MaxDevices);
        foreach (var row in over) End(row, SessionEndReason.DeviceLimit);
        await db.SaveChangesAsync(ct);
        return (expired, over);
    }

    private void End(UserSession row, SessionEndReason reason)
    {
        row.RevokedAt = clock.GetUtcNow();
        row.EndReason = reason;
    }

    private void Audit(UserSession row, (string Source, Guid? UserId, string? UserName) actor, Guid? fromSessionId) =>
        audit.Enqueue(new ChangeRecord(clock.GetUtcNow(), actor.Source, actor.UserId, actor.UserName, OfficeIdentityDbContext.Schema, nameof(UserSession),
            row.Id.ToString(), Label(row), "Modified",
            [
                new FieldChange("EndReason", null, row.EndReason.ToString()),
                new FieldChange("SessionUserId", null, row.UserId.ToString()),
                new FieldChange("FromSessionId", null, fromSessionId?.ToString()),
            ]));

    private static string Label(UserSession row) => string.Join(" · ", new[] { row.Browser, row.Os, row.Ip }.Where(x => x is not null));

    private static void Describe(UserSession row, SessionClient client)
    {
        row.Ip = Cut(client.Ip, UserSession.MaxIp);
        row.UserAgent = client.UserAgent;
        row.Browser = Cut(UserAgents.Browser(client.UserAgent), UserSession.MaxLabel);
        row.Os = UserAgents.Platform(client.UserAgent);
    }

    private static string? Cut(string? value, int max) => value is null || value.Length <= max ? value : value[..max];
}

public sealed class SessionCleaner(IServiceScopeFactory scopes, ILogger<SessionCleaner> log) : BackgroundService
{
    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        using var timer = new PeriodicTimer(TimeSpan.FromHours(1));
        while (await timer.WaitForNextTickAsync(stoppingToken))
        {
            try
            {
                await using var scope = scopes.CreateAsyncScope();
                await scope.ServiceProvider.GetRequiredService<UserSessions>().SweepAsync(stoppingToken);
            }
            catch (Exception ex) when (ex is not OperationCanceledException)
            {
                log.LogWarning(ex, "Dọn phiên đăng nhập cũ thất bại");
            }
        }
    }
}
