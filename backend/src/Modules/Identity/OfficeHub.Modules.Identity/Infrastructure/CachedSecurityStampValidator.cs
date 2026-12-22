using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Authentication.Cookies;
using Microsoft.AspNetCore.Identity;
using Microsoft.Extensions.Options;
using OfficeHub.BuildingBlocks.Configuration;
using OfficeHub.Modules.Identity.Domain;

namespace OfficeHub.Modules.Identity.Infrastructure;

public sealed class CachedSecurityStampValidator(
    AuthCache cache, SignInManager<AppUser> signIn, IOptions<IdentityOptions> identity, RuntimeConfig runtime, TimeProvider clock) : ISecurityStampValidator
{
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
        var loginAt = SessionRules.ReadLoginAt(props.Items);
        if (loginAt is null) SessionRules.WriteLoginAt(props.Items, now);
        if (SessionRules.Check(props.IssuedUtc, loginAt, now, session) != SessionRules.Verdict.Ok)
        {
            context.RejectPrincipal();
            await signIn.SignOutAsync();
            return;
        }
        props.ExpiresUtc = (props.IssuedUtc ?? now) + session.Idle;

        context.ReplacePrincipal(new(snapshot.ToIdentity(IdentityConstants.ApplicationScheme, o.UserNameClaimType, o.RoleClaimType, runtime.TwoFactor)));
        context.ShouldRenew = true;
        if (!context.Options.SlidingExpiration) context.Properties.IssuedUtc = clock.GetUtcNow();
    }
}
