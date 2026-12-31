using System.Runtime.CompilerServices;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Diagnostics;
using OfficeHub.Modules.Identity.Domain;

namespace OfficeHub.Modules.Identity.Infrastructure;

public sealed class AuthCacheSaveChangesInterceptor(AuthCacheInvalidator invalidator) : SaveChangesInterceptor
{
    private readonly ConditionalWeakTable<DbContext, HashSet<string>> _pending = new();

    public override InterceptionResult<int> SavingChanges(DbContextEventData eventData, InterceptionResult<int> result)
    {
        Collect(eventData.Context);
        return result;
    }

    public override ValueTask<InterceptionResult<int>> SavingChangesAsync(DbContextEventData eventData, InterceptionResult<int> result,
        CancellationToken cancellationToken = default)
    {
        Collect(eventData.Context);
        return ValueTask.FromResult(result);
    }

    public override int SavedChanges(SaveChangesCompletedEventData eventData, int result)
    {
        Flush(eventData.Context).AsTask().GetAwaiter().GetResult();
        return result;
    }

    public override async ValueTask<int> SavedChangesAsync(SaveChangesCompletedEventData eventData, int result,
        CancellationToken cancellationToken = default)
    {
        await Flush(eventData.Context);
        return result;
    }

    public override void SaveChangesFailed(DbContextErrorEventData eventData) => Flush(eventData.Context).AsTask().GetAwaiter().GetResult();

    public override Task SaveChangesFailedAsync(DbContextErrorEventData eventData, CancellationToken cancellationToken = default) =>
        Flush(eventData.Context).AsTask();

    public override void SaveChangesCanceled(DbContextEventData eventData) => Flush(eventData.Context).AsTask().GetAwaiter().GetResult();

    public override Task SaveChangesCanceledAsync(DbContextEventData eventData, CancellationToken cancellationToken = default) =>
        Flush(eventData.Context).AsTask();

    public static HashSet<string> TagsFor(DbContext context)
    {
        if (context.ChangeTracker.AutoDetectChangesEnabled) context.ChangeTracker.DetectChanges();
        var tags = new HashSet<string>();
        foreach (var e in context.ChangeTracker.Entries())
        {
            if (e.State is not (EntityState.Added or EntityState.Modified or EntityState.Deleted)) continue;
            switch (e.Entity)
            {
                case AppUser u: tags.Add(AuthCacheTags.User(u.Id)); break;
                case IdentityUserRole<Guid> ur: tags.Add(AuthCacheTags.User(ur.UserId)); break;
                case IdentityUserClaim<Guid> uc: tags.Add(AuthCacheTags.User(uc.UserId)); break;
                case IdentityRole<Guid> or IdentityRoleClaim<Guid>: tags.Add(AuthCacheTags.All); break;
                case AccessToken t when e.State != EntityState.Added: tags.Add(AuthCacheTags.Token(t.Id)); break;
                case OAuthGrant g when e.State != EntityState.Added: tags.Add(AuthCacheTags.Grant(g.Id)); break;
                case UserSession s when e.State != EntityState.Added: tags.Add(AuthCacheTags.Session(s.Id)); break;
            }
        }
        return tags;
    }

    private void Collect(DbContext? context)
    {
        if (context is not OfficeIdentityDbContext) return;
        var tags = TagsFor(context);
        if (tags.Count == 0) return;
        var pending = _pending.GetValue(context, _ => []);
        lock (pending) pending.UnionWith(tags);
    }

    private ValueTask Flush(DbContext? context)
    {
        if (context is null || !_pending.TryGetValue(context, out var pending)) return ValueTask.CompletedTask;
        _pending.Remove(context);
        string[] tags;
        lock (pending) tags = [.. pending];
        return invalidator.InvalidateAsync(tags);
    }
}
