using System.ComponentModel.DataAnnotations;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Routing;
using OfficeHub.BuildingBlocks.Auth;
using OfficeHub.BuildingBlocks.Configuration;
using OfficeHub.Modules.Identity.Domain;
using OfficeHub.Modules.Identity.Infrastructure;

namespace OfficeHub.Modules.Identity.Features.Auth;

public sealed record LoginRequest([Required] string Login, [Required] string Password, bool RememberMe = true);
public sealed record ChangePasswordRequest([Required] string CurrentPassword, [Required] string NewPassword);
public sealed record MeResponse(Guid Id, string UserName, string? Email, string FullName, string[] Roles, bool MustChangePassword,
    JsonElement? Avatar = null, bool TwoFactorEnabled = false, bool MustSetupTwoFactor = false, bool IsBot = false);

internal static class AuthEndpoints
{
    public static void Map(IEndpointRouteBuilder api)
    {
        var g = api.MapGroup("/auth").WithTags("Auth");

        g.MapPost("/login", LoginAsync).AllowAnonymous().RequireRateLimiting(Infrastructure.RateLimits.Auth);
        g.MapPost("/logout", LogoutAsync).RequireAuthorization();
        g.MapGet("/me", MeAsync).RequireAuthorization();
        g.MapPost("/change-password", ChangePasswordAsync).RequireAuthorization().RequireRateLimiting(Infrastructure.RateLimits.Auth);
    }

    internal static string LoginFailedMessage(PasswordPolicySettings p) => $"Sai tài khoản hoặc mật khẩu. Sai nhiều lần liên tiếp sẽ bị tạm chặn {p.BlockText}.";
    private static ProblemHttpResult LoginFailed(RuntimeConfig runtime) =>
        TypedResults.Problem(LoginFailedMessage(runtime.Password), statusCode: StatusCodes.Status401Unauthorized);

    private static readonly Lazy<string> DummyHash = new(() => new PasswordHasher<AppUser>().HashPassword(new AppUser(), Guid.NewGuid().ToString()));

    private static async Task<Results<Ok<MeResponse>, ProblemHttpResult>> LoginAsync(
        LoginRequest req, HttpContext ctx, UserManager<AppUser> users, SignInManager<AppUser> signIn, OfficeIdentityDbContext db,
        TimeProvider clock, LoginThrottle throttle, RuntimeConfig runtime, UserSessions sessions, NewSignInAlert alert, CancellationToken ct)
    {
        var previous = ctx.User.GetSessionId();
        var login = (req.Login ?? "").Trim();
        var user = login.Length == 0 ? null : await users.FindByNameAsync(login) ?? await users.FindByEmailAsync(login);
        var account = user?.Id.ToString() ?? "?" + login.ToLowerInvariant();
        var ip = ctx.Connection.RemoteIpAddress?.ToString() ?? "?";
        if (await throttle.IsBlockedAsync(account, ip, ct)) return LoginFailed(runtime);

        if (user is null || !user.IsActive)
        {
            users.PasswordHasher.VerifyHashedPassword(new AppUser(), DummyHash.Value, req.Password ?? "");
            await throttle.FailAsync(account, ip, ct);
            return LoginFailed(runtime);
        }

        var result = await signIn.PasswordSignInAsync(user, req.Password ?? "", req.RememberMe, lockoutOnFailure: false);
        if (result.IsLockedOut) return LoginFailed(runtime);
        if (result.RequiresTwoFactor)
        {
            await throttle.SucceedAsync(account, ip, ct);
            return TypedResults.Problem("Cần mã xác thực 2 lớp", statusCode: StatusCodes.Status403Forbidden, title: "2fa_required");
        }
        if (!result.Succeeded)
        {
            await throttle.FailAsync(account, ip, ct);
            return LoginFailed(runtime);
        }
        await throttle.SucceedAsync(account, ip, ct);

        var now = clock.GetUtcNow();
        await SessionSignIn.SignInAsync(ctx, signIn, sessions, alert, user, req.RememberMe, now, previous);

        user.LastLoginAt = now;
        await users.UpdateAsync(user);
        return TypedResults.Ok(await ToMe(user, users, db, runtime));
    }

    private static async Task<NoContent> LogoutAsync(HttpContext ctx, SignInManager<AppUser> signIn, UserSessions sessions, CancellationToken ct)
    {
        if (!ctx.User.IsAccessToken() && ctx.User.GetSessionId() is { } current) await sessions.EndAsync(current, SessionEndReason.Logout, ct);
        await signIn.SignOutAsync();
        return TypedResults.NoContent();
    }

    private static async Task<Results<Ok<MeResponse>, UnauthorizedHttpResult>> MeAsync(HttpContext ctx, UserManager<AppUser> users,
        OfficeIdentityDbContext db, RuntimeConfig runtime)
    {
        var user = await users.GetUserAsync(ctx.User);
        return user is { IsActive: true } ? TypedResults.Ok(await ToMe(user, users, db, runtime)) : TypedResults.Unauthorized();
    }

    private static async Task<Results<NoContent, ValidationProblem, UnauthorizedHttpResult>> ChangePasswordAsync(
        ChangePasswordRequest req, HttpContext ctx, UserManager<AppUser> users, SignInManager<AppUser> signIn, OfficeIdentityDbContext db,
        AuthCacheInvalidator cache, RuntimeConfig runtime, TimeProvider clock, UserSessions sessions, CancellationToken ct)
    {
        var user = await users.GetUserAsync(ctx.User);
        if (user is null) return TypedResults.Unauthorized();
        var missing = new Dictionary<string, string[]>();
        if (string.IsNullOrEmpty(req.CurrentPassword)) missing["currentPassword"] = ["Nhập mật khẩu hiện tại"];
        if (string.IsNullOrEmpty(req.NewPassword)) missing["newPassword"] = ["Nhập mật khẩu mới"];
        if (missing.Count > 0) return TypedResults.ValidationProblem(missing);

        if (await users.IsLockedOutAsync(user))
            return TypedResults.ValidationProblem(new Dictionary<string, string[]> { ["currentPassword"] = [$"Tạm khoá do nhập sai nhiều lần, thử lại sau {runtime.Password.BlockText}"] });
        var result = await users.ChangePasswordAsync(user, req.CurrentPassword, req.NewPassword);
        if (!result.Succeeded && result.Errors.Any(e => e.Code == "PasswordMismatch")) await users.AccessFailedAsync(user);
        if (!result.Succeeded)
            return TypedResults.ValidationProblem(result.Errors.GroupBy(e => e.Code).ToDictionary(g => g.Key, g => g.Select(e => e.Description).ToArray()));

        user.MustChangePassword = false;
        await users.UpdateAsync(user);
        await AiAccessRevoker.RevokeAllAsync(db, cache, user.Id, clock.GetUtcNow(), ct);
        await sessions.RevokeAllAsync(user.Id, SessionEndReason.PasswordChanged, ctx.User.GetSessionId(), ct);
        await signIn.RefreshSignInAsync(user);
        return TypedResults.NoContent();
    }

    internal static async Task<MeResponse> ToMe(AppUser u, UserManager<AppUser> users, OfficeIdentityDbContext db, RuntimeConfig runtime)
    {
        var look = await db.UserAvatars.AsNoTracking().Where(a => a.UserId == u.Id).Select(a => a.Look).FirstOrDefaultAsync();
        var roles = await users.GetRolesAsync(u);
        return new(u.Id, u.UserName!, u.Email, u.FullName, [.. roles], u.MustChangePassword,
            look is null ? null : JsonDocument.Parse(look).RootElement.Clone(),
            u.TwoFactorEnabled, !u.TwoFactorEnabled && TwoFactorPolicy.IsRequiredFor(roles, u.IsBot, runtime.TwoFactor), u.IsBot);
    }
}
