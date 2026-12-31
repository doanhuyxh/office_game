using System.Security.Claims;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Authentication.Cookies;
using Microsoft.AspNetCore.Identity;
using Microsoft.Extensions.Options;
using OfficeHub.BuildingBlocks.Auth;
using OfficeHub.BuildingBlocks.Configuration;
using OfficeHub.Modules.Identity.Domain;

namespace OfficeHub.Modules.Identity.Infrastructure;

public sealed class CachedSecurityStampValidator(
    AuthCache cache, UserSessions sessions, SignInManager<AppUser> signIn, IOptions<IdentityOptions> identity, RuntimeConfig runtime, TimeProvider clock) : ISecurityStampValidator
{
    private static readonly SemaphoreSlim LegacyGate = new(1, 1);

    private async Task<SessionAuthSnapshot?> StartLegacyAsync(Guid id, UserAuthSnapshot user, DateTimeOffset signedInAt, SessionClient client,
        CancellationToken ct)
    {
        await LegacyGate.WaitAsync(ct);
        try
        {
            if (await cache.GetSessionAsync(id, ct) is { } existing) return existing;
            var name = user.Claims.FirstOrDefault(c => c.Type == ClaimNames.FullName)?.Value;
            await sessions.StartAsync(id, user.UserId, name, signedInAt, client, ct);
            return await cache.GetSessionAsync(id, ct);
        }
        finally
        {
            LegacyGate.Release();
        }
    }

    public async Task ValidateAsync(CookieValidatePrincipalContext context)
    {
        var o = identity.Value.ClaimsIdentity;
        var principal = context.Principal;
        var snapshot = Guid.TryParse(principal?.FindFirst(o.UserIdClaimType)?.Value, out var userId)
            ? await cache.GetUserAsync(userId, context.HttpContext.RequestAborted)
            : null;
        if (snapshot is null || snapshot.SecurityStamp != principal?.FindFirst(o.SecurityStampClaimType)?.Value)
        {
            context.RejectPrincipal();
            await signIn.SignOutAsync();
            await context.HttpContext.SignOutAsync(IdentityConstants.TwoFactorRememberMeScheme);
            return;
        }

        var props = context.Properties;
        var now = clock.GetUtcNow();
        var session = runtime.Session;
        var ct = context.HttpContext.RequestAborted;
        var sessionId = SessionRules.ReadSessionId(props.Items);
        var loginAt = SessionRules.ReadLoginAt(props.Items);
        if (loginAt is null) SessionRules.WriteLoginAt(props.Items, now);
        if (SessionRules.Check(props.IssuedUtc, loginAt, now, session) != SessionRules.Verdict.Ok)
        {
            if (sessionId is { } expired) await sessions.ExpireIfDueAsync(expired, ct);
            context.RejectPrincipal();
            await signIn.SignOutAsync();
            return;
        }
        props.ExpiresUtc = (props.IssuedUtc ?? now) + session.Idle;

        var client = SessionClient.From(context.HttpContext);
        if (client.UserAgent is null) client = new(null, null);
        SessionAuthSnapshot? row;
        if (sessionId is { } known) row = await cache.GetSessionAsync(known, ct);
        else
        {
            var legacy = SessionRules.LegacySessionId(userId, snapshot.SecurityStamp, loginAt ?? props.IssuedUtc ?? now);
            row = await cache.GetSessionAsync(legacy, ct) ?? await StartLegacyAsync(legacy, snapshot,
                loginAt ?? (props.IssuedUtc ?? now) - ReauthRules.RecentLoginWindow - TimeSpan.FromMinutes(1), client, ct);
            SessionRules.WriteSessionId(props.Items, legacy);
        }
        if (row is null || row.Revoked || row.UserId != userId)
        {
            context.RejectPrincipal();
            await signIn.SignOutAsync();
            return;
        }
        if (now - row.LastSeenAt >= SessionRules.TouchInterval || (!row.HasUserAgent && client.UserAgent is not null))
            await sessions.TouchAsync(row.SessionId, client, ct);

        var claims = snapshot.ToIdentity(IdentityConstants.ApplicationScheme, o.UserNameClaimType, o.RoleClaimType, runtime.TwoFactor);
        claims.AddClaim(new Claim(ClaimNames.SessionId, row.SessionId.ToString()));
        context.ReplacePrincipal(new(claims));
        context.ShouldRenew = true;
        if (!context.Options.SlidingExpiration) context.Properties.IssuedUtc = clock.GetUtcNow();
    }
}
