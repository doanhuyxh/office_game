using System.Security.Claims;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Identity;
using OfficeHub.Modules.Identity.Domain;
using OfficeHub.Modules.Identity.Infrastructure;

namespace OfficeHub.Modules.Identity.Features.Auth;

internal static class SessionSignIn
{
    public static async Task SignInAsync(HttpContext ctx, SignInManager<AppUser> signIn, UserSessions sessions, AppUser user, bool rememberMe,
        DateTimeOffset now, Guid? previous, params Claim[] claims)
    {
        if (previous is { } replaced) await sessions.EndAsync(replaced, SessionEndReason.Replaced, ctx.RequestAborted);
        var id = Guid.CreateVersion7();
        await sessions.StartAsync(id, user.Id, user.FullName, now, SessionClient.From(ctx), ctx.RequestAborted);
        var properties = new AuthenticationProperties { IsPersistent = rememberMe };
        SessionRules.WriteSessionId(properties.Items, id);
        SessionRules.WriteLoginAt(properties.Items, now);
        await signIn.SignInWithClaimsAsync(user, properties, claims);
    }
}
