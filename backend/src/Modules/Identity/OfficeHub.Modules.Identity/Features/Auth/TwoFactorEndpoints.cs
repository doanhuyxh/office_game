using System.Security.Claims;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Routing;
using Microsoft.Extensions.Options;
using OfficeHub.BuildingBlocks.Auth;
using OfficeHub.BuildingBlocks.Configuration;
using OfficeHub.BuildingBlocks.Http;
using OfficeHub.Modules.Identity.Domain;
using OfficeHub.Modules.Identity.Infrastructure;

namespace OfficeHub.Modules.Identity.Features.Auth;

public sealed record TwoFactorStatusDto(bool Enabled, bool Required, int RecoveryCodesLeft);
public sealed record TwoFactorSetupDto(string SharedKey, string AuthenticatorUri);
public sealed record TwoFactorSetupRequest(bool Reset = false);
public sealed record TwoFactorCodeRequest(string Code);
public sealed record TwoFactorDisableRequest(string CurrentPassword, string Code);
public sealed record RecoveryCodesDto(string[] RecoveryCodes);
public sealed record LoginTwoFactorRequest(string Code, bool IsRecoveryCode = false, bool RememberMe = true);

internal static class TwoFactorEndpoints
{
    private const string InvalidCode = "Mã xác thực không đúng hoặc đã hết hạn";

    public static void Map(IEndpointRouteBuilder api)
    {
        var g = api.MapGroup("/auth/2fa").WithTags("Auth").RequireAuthorization();
        g.MapGet("/status", StatusAsync);
        g.MapPost("/setup", SetupAsync);
        g.MapPost("/enable", EnableAsync).RequireRateLimiting(RateLimits.Auth);
        g.MapPost("/disable", DisableAsync).RequireRateLimiting(RateLimits.Auth);
        g.MapPost("/recovery-codes", RegenerateCodesAsync).RequireRateLimiting(RateLimits.Auth);

        api.MapPost("/auth/login/2fa", LoginAsync).WithTags("Auth").AllowAnonymous().RequireRateLimiting(RateLimits.Auth);
    }

    private static async Task<Results<Ok<TwoFactorStatusDto>, UnauthorizedHttpResult>> StatusAsync(ClaimsPrincipal principal, UserManager<AppUser> users, RuntimeConfig runtime)
    {
        var user = await users.GetUserAsync(principal);
        if (user is null) return TypedResults.Unauthorized();
        return TypedResults.Ok(new TwoFactorStatusDto(user.TwoFactorEnabled, TwoFactorPolicy.IsRequiredFor(await users.GetRolesAsync(user), user.IsBot, runtime.TwoFactor),
            user.TwoFactorEnabled ? await users.CountRecoveryCodesAsync(user) : 0));
    }

    private static async Task<Results<Ok<TwoFactorSetupDto>, UnauthorizedHttpResult, ProblemHttpResult>> SetupAsync(
        TwoFactorSetupRequest? req, ClaimsPrincipal principal, UserManager<AppUser> users, SignInManager<AppUser> signIn, IOptions<AppSettings> app,
        UserSessions sessions)
    {
        var user = await users.GetUserAsync(principal);
        if (user is null) return TypedResults.Unauthorized();
        if (user.TwoFactorEnabled) return Problems.Conflict("Xác thực 2 lớp đang bật. Muốn đổi điện thoại: tắt rồi bật lại, hoặc nhờ HR đặt lại.");

        var key = await users.GetAuthenticatorKeyAsync(user);
        if (string.IsNullOrEmpty(key) || req?.Reset == true)
        {
            await users.ResetAuthenticatorKeyAsync(user);
            await sessions.RevokeAllAsync(user.Id, SessionEndReason.TwoFactorChanged, principal.GetSessionId());
            await signIn.RefreshSignInAsync(user);
            key = await users.GetAuthenticatorKeyAsync(user);
        }
        var account = string.IsNullOrWhiteSpace(user.Email) ? user.UserName! : user.Email;
        return TypedResults.Ok(new TwoFactorSetupDto(TwoFactorRules.FormatKey(key!), TwoFactorRules.AuthenticatorUri(app.Value.Name, account, key!)));
    }

    private static async Task<Results<Ok<RecoveryCodesDto>, ValidationProblem, UnauthorizedHttpResult, ProblemHttpResult>> EnableAsync(
        TwoFactorCodeRequest req, ClaimsPrincipal principal, UserManager<AppUser> users, SignInManager<AppUser> signIn, UserSessions sessions)
    {
        var user = await users.GetUserAsync(principal);
        if (user is null) return TypedResults.Unauthorized();
        if (user.TwoFactorEnabled) return Problems.Conflict("Xác thực 2 lớp đã bật");
        if (string.IsNullOrEmpty(await users.GetAuthenticatorKeyAsync(user)))
            return Problems.Conflict("Chưa tạo mã thiết lập, tải lại trang rồi quét mã QR");
        switch (await CheckCodeAsync(users, user, req.Code))
        {
            case CodeCheck.Locked: return LockedOut(users);
            case CodeCheck.Invalid: return CodeError();
        }

        await users.SetTwoFactorEnabledAsync(user, true);
        var codes = await users.GenerateNewTwoFactorRecoveryCodesAsync(user, TwoFactorRules.RecoveryCodeCount);
        await sessions.RevokeAllAsync(user.Id, SessionEndReason.TwoFactorChanged, principal.GetSessionId());
        await signIn.RefreshSignInAsync(user);
        return TypedResults.Ok(new RecoveryCodesDto([.. codes ?? []]));
    }

    private static async Task<Results<NoContent, ValidationProblem, UnauthorizedHttpResult, ProblemHttpResult>> DisableAsync(
        TwoFactorDisableRequest req, ClaimsPrincipal principal, UserManager<AppUser> users, SignInManager<AppUser> signIn, RuntimeConfig runtime,
        UserSessions sessions)
    {
        var user = await users.GetUserAsync(principal);
        if (user is null) return TypedResults.Unauthorized();
        if (!user.TwoFactorEnabled) return Problems.Conflict("Xác thực 2 lớp chưa bật");
        if (TwoFactorPolicy.IsRequiredFor(await users.GetRolesAsync(user), user.IsBot, runtime.TwoFactor))
            return Problems.Conflict(TwoFactorPolicy.CannotDisableMessage);
        if (await users.IsLockedOutAsync(user)) return LockedOut(users);
        if (!await users.CheckPasswordAsync(user, req.CurrentPassword ?? ""))
        {
            await users.AccessFailedAsync(user);
            return new Validation().Add("currentPassword", "Mật khẩu hiện tại không đúng").Problem();
        }
        switch (await CheckCodeAsync(users, user, req.Code))
        {
            case CodeCheck.Locked: return LockedOut(users);
            case CodeCheck.Invalid: return CodeError();
        }

        await users.ClearTwoFactorAsync(user);
        await sessions.RevokeAllAsync(user.Id, SessionEndReason.TwoFactorChanged, principal.GetSessionId());
        await signIn.RefreshSignInAsync(user);
        return TypedResults.NoContent();
    }

    private static async Task<Results<Ok<RecoveryCodesDto>, ValidationProblem, UnauthorizedHttpResult, ProblemHttpResult>> RegenerateCodesAsync(
        TwoFactorCodeRequest req, ClaimsPrincipal principal, UserManager<AppUser> users)
    {
        var user = await users.GetUserAsync(principal);
        if (user is null) return TypedResults.Unauthorized();
        if (!user.TwoFactorEnabled) return Problems.Conflict("Xác thực 2 lớp chưa bật");
        switch (await CheckCodeAsync(users, user, req.Code))
        {
            case CodeCheck.Locked: return LockedOut(users);
            case CodeCheck.Invalid: return CodeError();
        }
        var codes = await users.GenerateNewTwoFactorRecoveryCodesAsync(user, TwoFactorRules.RecoveryCodeCount);
        return TypedResults.Ok(new RecoveryCodesDto([.. codes ?? []]));
    }

    private static async Task<Results<Ok<MeResponse>, ProblemHttpResult>> LoginAsync(
        LoginTwoFactorRequest req, UserManager<AppUser> users, SignInManager<AppUser> signIn, OfficeIdentityDbContext db, TimeProvider clock,
        RuntimeConfig runtime, HttpContext ctx, UserSessions sessions, NewSignInAlert alert)
    {
        var previous = ctx.User.GetSessionId();
        var user = await signIn.GetTwoFactorAuthenticationUserAsync();
        if (user is null)
            return TypedResults.Problem("Phiên đăng nhập đã hết hạn, nhập lại mật khẩu", statusCode: StatusCodes.Status401Unauthorized, title: "2fa_expired");
        if (!user.IsActive)
            return TypedResults.Problem("Sai tài khoản hoặc mật khẩu", statusCode: StatusCodes.Status401Unauthorized);
        if (await users.IsLockedOutAsync(user)) return LockedOut(users);

        SignInResult result;
        if (req.IsRecoveryCode)
        {
            result = await signIn.TwoFactorRecoveryCodeSignInAsync(TwoFactorRules.NormalizeRecoveryCode(req.Code));
            if (!result.Succeeded)
            {
                // Identity không đếm sai cho mã dự phòng → tự đếm để chống dò.
                await users.AccessFailedAsync(user);
                if (await users.IsLockedOutAsync(user)) return LockedOut(users);
            }
        }
        else
        {
            var code = TwoFactorRules.NormalizeCode(req.Code);
            result = await signIn.TwoFactorAuthenticatorSignInAsync(code, req.RememberMe, rememberClient: false);
        }

        if (result.IsLockedOut) return LockedOut(users);
        if (!result.Succeeded) return TypedResults.Problem(InvalidCode, statusCode: StatusCodes.Status401Unauthorized, title: "2fa_invalid");

        var now = clock.GetUtcNow();
        await SessionSignIn.SignInAsync(ctx, signIn, sessions, alert, user, req.RememberMe, now, previous, new Claim("amr", "mfa"));

        user.LastLoginAt = now;
        await users.UpdateAsync(user);
        return TypedResults.Ok(await AuthEndpoints.ToMe(user, users, db, runtime));
    }

    internal static async Task<bool> VerifyTotpAsync(UserManager<AppUser> users, AppUser user, string? raw)
    {
        var code = TwoFactorRules.NormalizeCode(raw);
        return TwoFactorRules.IsTotpFormat(code)
            && await users.VerifyTwoFactorTokenAsync(user, users.Options.Tokens.AuthenticatorTokenProvider, code);
    }

    private enum CodeCheck { Ok, Invalid, Locked }

    private static async Task<CodeCheck> CheckCodeAsync(UserManager<AppUser> users, AppUser user, string? raw)
    {
        if (await users.IsLockedOutAsync(user)) return CodeCheck.Locked;
        if (await VerifyTotpAsync(users, user, raw)) return CodeCheck.Ok;
        await users.AccessFailedAsync(user);
        return await users.IsLockedOutAsync(user) ? CodeCheck.Locked : CodeCheck.Invalid;
    }

    private static ValidationProblem CodeError() => new Validation().Add("code", InvalidCode).Problem();

    private static ProblemHttpResult LockedOut(UserManager<AppUser> users) => TypedResults.Problem(
        $"Tài khoản tạm khoá do đăng nhập sai nhiều lần, thử lại sau {PasswordPolicySettings.FormatDuration(users.Options.Lockout.DefaultLockoutTimeSpan)}",
        statusCode: StatusCodes.Status423Locked);
}
