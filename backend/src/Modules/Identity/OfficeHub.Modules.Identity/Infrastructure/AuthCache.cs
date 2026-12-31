using System.Collections.Concurrent;
using System.ComponentModel;
using System.Diagnostics;
using System.Security.Claims;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Caching.Hybrid;
using OfficeHub.BuildingBlocks.Auth;
using OfficeHub.BuildingBlocks.Configuration;
using OfficeHub.Modules.Identity.Domain;

namespace OfficeHub.Modules.Identity.Infrastructure;

public static class AuthCacheTags
{
    public const string All = "identity";
    public const string Tokens = "identity:tokens";
    public static string User(Guid userId) => $"user:{userId}";
    public static string Token(Guid tokenId) => $"token:{tokenId}";
    public static string Grant(Guid grantId) => $"grant:{grantId}";
    public static string Session(Guid sessionId) => $"session:{sessionId}";

    public static string UserKey(Guid userId) => $"identity:user:{userId}";
    public static string TokenKey(string tokenHash) => $"identity:token:{tokenHash}";
    public static string SessionKey(Guid sessionId) => $"identity:session:{sessionId}";
}

public sealed record CachedClaim(string Type, string Value);

[ImmutableObject(true)]
public sealed record UserAuthSnapshot(
    Guid UserId, string? SecurityStamp, bool IsActive, bool MustChangePassword, bool LockoutEnabled, DateTimeOffset? LockoutEnd,
    bool TwoFactorEnabled, bool IsBot, IReadOnlyList<string> Roles, IReadOnlyList<CachedClaim> Claims, long LoadedAt)
{
    public bool IsLockedOut(DateTimeOffset now) => LockoutEnabled && LockoutEnd is { } end && end > now;

    public IEnumerable<string> Tags => [AuthCacheTags.All, AuthCacheTags.User(UserId)];

    public ClaimsIdentity ToIdentity(string authenticationType, string nameType, string roleType, TwoFactorSettings twoFactor)
    {
        var claims = Claims.Where(c => c.Type != ClaimNames.MustSetupTwoFactor).Select(c => new Claim(c.Type, c.Value)).ToList();
        if (!TwoFactorEnabled && TwoFactorPolicy.IsRequiredFor(Roles, IsBot, twoFactor)) claims.Add(new Claim(ClaimNames.MustSetupTwoFactor, "true"));
        return new(claims, authenticationType, nameType, roleType);
    }

    public static UserAuthSnapshot From(AppUser user, ClaimsPrincipal principal, string roleClaimType, long loadedAt) =>
        new(user.Id, user.SecurityStamp, user.IsActive, user.MustChangePassword, user.LockoutEnabled, user.LockoutEnd, user.TwoFactorEnabled, user.IsBot,
            principal.FindAll(roleClaimType).Select(c => c.Value).ToArray(),
            principal.Claims.Select(c => new CachedClaim(c.Type, c.Value)).ToArray(), loadedAt);
}

[ImmutableObject(true)]
public sealed record TokenAuthSnapshot(
    Guid TokenId, Guid UserId, string Name, DateTimeOffset ExpiresAt, DateTimeOffset? RevokedAt, Guid? GrantId, bool GrantRevoked,
    DateTimeOffset? LastUsedAt, long LoadedAt)
{
    public bool IsUsable(DateTimeOffset now) => RevokedAt is null && ExpiresAt > now;

    public IEnumerable<string> Tags => GrantId is { } g
        ? [AuthCacheTags.All, AuthCacheTags.Tokens, AuthCacheTags.User(UserId), AuthCacheTags.Token(TokenId), AuthCacheTags.Grant(g)]
        : [AuthCacheTags.All, AuthCacheTags.Tokens, AuthCacheTags.User(UserId), AuthCacheTags.Token(TokenId)];
}

[ImmutableObject(true)]
public sealed record SessionAuthSnapshot(Guid SessionId, Guid UserId, DateTimeOffset LastSeenAt, bool Revoked, bool HasUserAgent, long LoadedAt)
{
    public IEnumerable<string> Tags => [AuthCacheTags.All, AuthCacheTags.Session(SessionId)];
}

public sealed class AuthCacheInvalidator(HybridCache cache)
{
    private static readonly long PruneAfter = (long)(AuthCache.Ttl.TotalSeconds * 2 * Stopwatch.Frequency);
    private const int PruneThreshold = 4096;
    private readonly ConcurrentDictionary<string, long> _invalidatedAt = new();

    public static long Now() => Stopwatch.GetTimestamp();

    public async ValueTask InvalidateAsync(IReadOnlyCollection<string> tags, CancellationToken ct = default)
    {
        if (tags.Count == 0) return;
        var now = Now();
        foreach (var tag in tags) _invalidatedAt[tag] = now;
        if (_invalidatedAt.Count > PruneThreshold) Prune(now);
        await cache.RemoveByTagAsync(tags, CancellationToken.None);
    }

    public ValueTask InvalidateUserAsync(Guid userId) => InvalidateAsync([AuthCacheTags.User(userId)]);

    public bool IsStale(long loadedAt, IEnumerable<string> tags)
    {
        foreach (var tag in tags)
            if (_invalidatedAt.TryGetValue(tag, out var at) && loadedAt <= at) return true;
        return false;
    }

    public ValueTask RemoveKeyAsync(string key) => cache.RemoveAsync(key, CancellationToken.None);

    private void Prune(long now)
    {
        foreach (var (tag, at) in _invalidatedAt)
            if (now - at > PruneAfter) _invalidatedAt.TryRemove(new KeyValuePair<string, long>(tag, at));
    }
}

public sealed class AuthCache(
    HybridCache cache, AuthCacheInvalidator invalidator, UserManager<AppUser> users, IUserClaimsPrincipalFactory<AppUser> principals,
    OfficeIdentityDbContext db)
{
    public static readonly TimeSpan Ttl = TimeSpan.FromSeconds(60);
    private const int MaxAttempts = 3;

    private static readonly HybridCacheEntryOptions Entry = new()
    {
        Expiration = Ttl,
        LocalCacheExpiration = Ttl,
        Flags = HybridCacheEntryFlags.DisableDistributedCache,
    };

    public async Task<UserAuthSnapshot?> GetUserAsync(Guid userId, CancellationToken ct = default)
    {
        var key = AuthCacheTags.UserKey(userId);
        string[] tags = [AuthCacheTags.All, AuthCacheTags.User(userId)];
        for (var i = 0; i < MaxAttempts; i++)
        {
            var snap = await cache.GetOrCreateAsync(key, (self: this, userId),
                static async (s, c) => await s.self.LoadUserAsync(s.userId, c), Entry, tags, ct);
            if (snap is null) { await cache.RemoveAsync(key, CancellationToken.None); return null; }
            if (!invalidator.IsStale(snap.LoadedAt, snap.Tags)) return snap;
            await cache.RemoveAsync(key, CancellationToken.None);
        }
        return await LoadUserAsync(userId, ct);
    }

    public async Task<TokenAuthSnapshot?> GetTokenAsync(string tokenHash, CancellationToken ct = default)
    {
        var key = AuthCacheTags.TokenKey(tokenHash);
        for (var i = 0; i < MaxAttempts; i++)
        {
            var snap = await cache.GetOrCreateAsync(key, (self: this, tokenHash),
                static async (s, c) => await s.self.LoadTokenAsync(s.tokenHash, c), Entry, [AuthCacheTags.All, AuthCacheTags.Tokens], ct);
            if (snap is null) { await cache.RemoveAsync(key, CancellationToken.None); return null; }
            if (!invalidator.IsStale(snap.LoadedAt, snap.Tags)) return snap;
            await cache.RemoveAsync(key, CancellationToken.None);
        }
        return await LoadTokenAsync(tokenHash, ct);
    }

    public async Task<SessionAuthSnapshot?> GetSessionAsync(Guid sessionId, CancellationToken ct = default)
    {
        var key = AuthCacheTags.SessionKey(sessionId);
        string[] tags = [AuthCacheTags.All, AuthCacheTags.Session(sessionId)];
        for (var i = 0; i < MaxAttempts; i++)
        {
            var snap = await cache.GetOrCreateAsync(key, (self: this, sessionId),
                static async (s, c) => await s.self.LoadSessionAsync(s.sessionId, c), Entry, tags, ct);
            if (snap is null) { await cache.RemoveAsync(key, CancellationToken.None); return null; }
            if (!invalidator.IsStale(snap.LoadedAt, snap.Tags)) return snap;
            await cache.RemoveAsync(key, CancellationToken.None);
        }
        return await LoadSessionAsync(sessionId, ct);
    }

    private async Task<SessionAuthSnapshot?> LoadSessionAsync(Guid sessionId, CancellationToken ct)
    {
        var loadedAt = AuthCacheInvalidator.Now();
        return await db.UserSessions.AsNoTracking()
            .Where(s => s.Id == sessionId)
            .Select(s => new SessionAuthSnapshot(s.Id, s.UserId, s.LastSeenAt, s.RevokedAt != null, s.UserAgent != null, loadedAt))
            .FirstOrDefaultAsync(ct);
    }

    private async Task<UserAuthSnapshot?> LoadUserAsync(Guid userId, CancellationToken ct)
    {
        var loadedAt = AuthCacheInvalidator.Now();
        var user = await users.FindByIdAsync(userId.ToString());
        if (user is null) return null;
        var principal = await principals.CreateAsync(user);
        return UserAuthSnapshot.From(user, principal, users.Options.ClaimsIdentity.RoleClaimType, loadedAt);
    }

    private async Task<TokenAuthSnapshot?> LoadTokenAsync(string tokenHash, CancellationToken ct)
    {
        var loadedAt = AuthCacheInvalidator.Now();
        return await db.AccessTokens.AsNoTracking()
            .Where(t => t.TokenHash == tokenHash)
            .Select(t => new TokenAuthSnapshot(t.Id, t.UserId, t.Name, t.ExpiresAt, t.RevokedAt, t.GrantId,
                t.GrantId != null && !db.OAuthGrants.Any(g => g.Id == t.GrantId && g.RevokedAt == null),
                t.LastUsedAt, loadedAt))
            .FirstOrDefaultAsync(ct);
    }
}
