using System.ComponentModel.DataAnnotations;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Routing;
using Microsoft.Extensions.Logging;
using OfficeHub.BuildingBlocks.Configuration;
using OfficeHub.Modules.Identity.Domain;
using OfficeHub.Modules.Identity.Infrastructure;

namespace OfficeHub.Modules.Identity.Features.Auth;

public sealed record ForgotPasswordRequest([Required] string Email);
public sealed record ResetPasswordRequest([Required] Guid UserId, [Required] string Token, [Required] string NewPassword);

public sealed record PasswordPolicyDto(int MinLength, bool RequireDigit, bool RequireLowercase, bool RequireUppercase, bool RequireNonAlphanumeric,
    string Description);

internal static class PasswordEndpoints
{
    public static void Map(IEndpointRouteBuilder api)
    {
        var g = api.MapGroup("/auth").WithTags("Auth").AllowAnonymous();
        g.MapPost("/forgot-password", ForgotAsync).RequireRateLimiting(RateLimits.Auth);
        g.MapPost("/reset-password", ResetAsync).RequireRateLimiting(RateLimits.Auth);
        g.MapGet("/password-policy", PolicyAsync);
    }

    private static Ok<PasswordPolicyDto> PolicyAsync(RuntimeConfig runtime)
    {
        var p = runtime.Password;
        return TypedResults.Ok(new PasswordPolicyDto(p.MinLength, p.RequireDigit, p.RequireLowercase, p.RequireUppercase, p.RequireNonAlphanumeric, p.Describe()));
    }

    public const int ForgotPerEmailPerHour = 3;

    private static async Task<NoContent> ForgotAsync(ForgotPasswordRequest req, UserManager<AppUser> users,
        OfficeIdentityDbContext db, IAttemptStore counter, TimeProvider clock, CancellationToken ct)
    {
        var email = (req.Email ?? "").Trim();
        if (email.Length == 0 || await counter.HitAsync("forgot|" + email.ToLowerInvariant(), TimeSpan.FromHours(1), ct) > ForgotPerEmailPerHour)
            return TypedResults.NoContent();
        var user = await users.FindByEmailAsync(email);
        if (user is { IsActive: true, Email: not null })
        {
            var now = clock.GetUtcNow();
            db.PasswordResetRequests.Add(new PasswordResetRequest { UserId = user.Id, CreatedAt = now, NextAttemptAt = now });
            await db.SaveChangesAsync(ct);
        }
        return TypedResults.NoContent();
    }

    private static async Task<Results<NoContent, ValidationProblem, ProblemHttpResult>> ResetAsync(
        ResetPasswordRequest req, UserManager<AppUser> users, OfficeIdentityDbContext db, AuthCacheInvalidator cache, TimeProvider clock,
        UserSessions sessions, CancellationToken ct)
    {
        var user = await users.FindByIdAsync(req.UserId.ToString());
        if (user is not { IsActive: true })
            return TypedResults.Problem("Link không hợp lệ hoặc đã hết hạn", statusCode: StatusCodes.Status400BadRequest);

        var result = await users.ResetPasswordAsync(user, req.Token, req.NewPassword);
        if (!result.Succeeded && result.Errors.Any(e => e.Code == "InvalidToken") && !await users.HasPasswordAsync(user)
            && (await users.VerifyUserTokenAsync(user, TokenOptions.DefaultProvider, PasswordResetTokens.InvitePurpose, req.Token)
                || await users.VerifyUserTokenAsync(user, TokenOptions.DefaultProvider, UserManager<AppUser>.ResetPasswordTokenPurpose, req.Token)))
            result = await users.AddPasswordAsync(user, req.NewPassword);
        if (!result.Succeeded)
        {
            if (result.Errors.Any(e => e.Code == "InvalidToken"))
                return TypedResults.Problem("Link không hợp lệ hoặc đã hết hạn", statusCode: StatusCodes.Status400BadRequest);
            return TypedResults.ValidationProblem(new Dictionary<string, string[]>
            {
                ["newPassword"] = [.. result.Errors.Select(e => e.Description)],
            });
        }

        user.EmailConfirmed = true;
        user.MustChangePassword = false;
        await users.UpdateAsync(user);
        await users.SetLockoutEndDateAsync(user, null);
        await users.ResetAccessFailedCountAsync(user);
        await sessions.RevokeAllAsync(user.Id, SessionEndReason.PasswordReset, ct: ct);
        await AiAccessRevoker.RevokeAllAsync(db, cache, user.Id, clock.GetUtcNow(), ct);
        return TypedResults.NoContent();
    }
}
