using OfficeHub.BuildingBlocks.Configuration;
using System.Collections.Concurrent;
using Microsoft.EntityFrameworkCore;

namespace OfficeHub.Modules.Identity.Infrastructure;

public interface IAttemptStore
{
    Task<int> CountAsync(string key, CancellationToken ct = default);
    Task<int> HitAsync(string key, TimeSpan window, CancellationToken ct = default);
    Task ResetAsync(string key, CancellationToken ct = default);
}

public sealed class DbAttemptStore(OfficeIdentityDbContext db, TimeProvider clock) : IAttemptStore
{
    public async Task<int> CountAsync(string key, CancellationToken ct = default)
    {
        var now = clock.GetUtcNow();
        return await db.AttemptCounters.AsNoTracking().Where(x => x.Key == key && x.Until > now).Select(x => x.Count).FirstOrDefaultAsync(ct);
    }

    public async Task<int> HitAsync(string key, TimeSpan window, CancellationToken ct = default)
    {
        var now = clock.GetUtcNow();
        var until = now + window;
        if (Random.Shared.Next(200) == 0)
            await db.AttemptCounters.Where(x => x.Until <= now).ExecuteDeleteAsync(ct);
        // ToListAsync (không SingleAsync): EF không bọc câu lệnh trong subquery — Postgres không cho INSERT … RETURNING trong FROM
        return (await db.Database.SqlQuery<int>($"""
            INSERT INTO identity.attempt_counters ("Key", "Count", "Until") VALUES ({key}, 1, {until})
            ON CONFLICT ("Key") DO UPDATE SET
              "Count" = CASE WHEN attempt_counters."Until" > {now} THEN attempt_counters."Count" + 1 ELSE 1 END,
              "Until" = CASE WHEN attempt_counters."Until" > {now} THEN attempt_counters."Until" ELSE {until} END
            RETURNING "Count" AS "Value"
            """).ToListAsync(ct)).Single();
    }

    public Task ResetAsync(string key, CancellationToken ct = default) => db.AttemptCounters.Where(x => x.Key == key).ExecuteDeleteAsync(ct);
}

public sealed class MemoryAttemptStore(TimeProvider clock) : IAttemptStore
{
    private readonly ConcurrentDictionary<string, (int Count, DateTimeOffset Until)> _hits = new();

    public Task<int> CountAsync(string key, CancellationToken ct = default)
    {
        var now = clock.GetUtcNow();
        return Task.FromResult(_hits.TryGetValue(key, out var h) && h.Until > now ? h.Count : 0);
    }

    public Task<int> HitAsync(string key, TimeSpan window, CancellationToken ct = default)
    {
        var now = clock.GetUtcNow();
        return Task.FromResult(_hits.AddOrUpdate(key, _ => (1, now + window), (_, h) => h.Until > now ? (h.Count + 1, h.Until) : (1, now + window)).Count);
    }

    public Task ResetAsync(string key, CancellationToken ct = default) { _hits.TryRemove(key, out _); return Task.CompletedTask; }
}

// Không dùng lockout của Identity: ai biết tên đăng nhập cũng khoá được tài khoản người khác 15 phút
public sealed class LoginThrottle(IAttemptStore store, PasswordPolicySettings policy)
{
    public int PerSourceLimit => policy.MaxFailures;
    public TimeSpan PerSourceWindow => policy.BlockFor;
    public const int PerAccountLimit = 30;
    public static readonly TimeSpan PerAccountWindow = TimeSpan.FromHours(1);

    private static string Source(string account, string ip) => $"s|{account}|{ip}";
    private static string Account(string account) => $"a|{account}";

    public async Task<bool> IsBlockedAsync(string account, string ip, CancellationToken ct = default) =>
        await store.CountAsync(Source(account, ip), ct) >= PerSourceLimit || await store.CountAsync(Account(account), ct) >= PerAccountLimit;

    public async Task FailAsync(string account, string ip, CancellationToken ct = default)
    {
        await store.HitAsync(Source(account, ip), PerSourceWindow, ct);
        await store.HitAsync(Account(account), PerAccountWindow, ct);
    }

    public Task SucceedAsync(string account, string ip, CancellationToken ct = default) => store.ResetAsync(Source(account, ip), ct);
}
