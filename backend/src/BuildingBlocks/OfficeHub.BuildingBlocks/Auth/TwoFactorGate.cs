using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Http;
using OfficeHub.BuildingBlocks.Configuration;

namespace OfficeHub.BuildingBlocks.Auth;

public static class TwoFactorPolicy
{
    public const string SetupRequiredTitle = "2fa_setup_required";
    public const string SetupRequiredMessage = "Cần bật xác thực 2 lớp trước khi tiếp tục (bắt buộc với tài khoản của bạn)";
    public const string TokenBlockedMessage = "Tài khoản cần bật xác thực 2 lớp trên web trước khi dùng kết nối AI (bắt buộc với tài khoản của bạn)";
    public const string CannotDisableMessage = "Tài khoản của bạn bắt buộc dùng xác thực 2 lớp, không thể tắt. Đổi điện thoại: nhờ admin / HR đặt lại.";

    public static readonly string[] AlwaysRequiredRoles = [Roles.Admin, Roles.Hr];

    public static bool IsRequiredFor(IEnumerable<string> roles, bool isBot, TwoFactorSettings settings)
    {
        var list = roles as ICollection<string> ?? [.. roles];
        bool Has(string r) => list.Contains(r, StringComparer.OrdinalIgnoreCase);
        if (AlwaysRequiredRoles.Any(Has)) return true;
        if (isBot) return false;
        return settings.Scope switch
        {
            TwoFactorScopes.All => true,
            TwoFactorScopes.Managers => Has(Roles.Manager),
            _ => false,
        };
    }

    private static readonly string[] Exempt =
    [
        "/api/auth/me",
        "/api/auth/logout",
        "/api/auth/login",
        "/api/auth/login/2fa",
        "/api/auth/change-password",
        "/api/auth/forgot-password",
        "/api/auth/reset-password",
        "/api/auth/password-policy",
        "/api/branding",
        "/api/branding/logo",
        "/api/auth/2fa/status",
        "/api/auth/2fa/setup",
        "/api/auth/2fa/enable",
    ];

    public static bool IsExempt(string? path)
    {
        if (string.IsNullOrEmpty(path)) return true;
        if (!path.StartsWith("/api/", StringComparison.OrdinalIgnoreCase) && !path.Equals("/api", StringComparison.OrdinalIgnoreCase)) return true;
        var p = path.TrimEnd('/');
        return Exempt.Any(e => string.Equals(e, p, StringComparison.OrdinalIgnoreCase));
    }

    public static bool MustSetup(this System.Security.Claims.ClaimsPrincipal user) =>
        user.HasClaim(ClaimNames.MustSetupTwoFactor, "true");

    public static IApplicationBuilder UseTwoFactorEnrollmentGate(this IApplicationBuilder app) => app.Use(async (ctx, next) =>
    {
        if (ctx.User.Identity?.IsAuthenticated == true && ctx.User.MustSetup() && !IsExempt(ctx.Request.Path.Value))
        {
            await Results.Problem(SetupRequiredMessage, statusCode: StatusCodes.Status403Forbidden, title: SetupRequiredTitle).ExecuteAsync(ctx);
            return;
        }
        await next(ctx);
    });
}

public static class PasswordChangePolicy
{
    public const string RequiredTitle = "password_change_required";
    public const string RequiredMessage = "Cần đổi mật khẩu tạm trước khi tiếp tục";

    public static bool MustChangePassword(this System.Security.Claims.ClaimsPrincipal user) =>
        user.HasClaim(ClaimNames.MustChangePassword, "true");

    public static IApplicationBuilder UsePasswordChangeGate(this IApplicationBuilder app) => app.Use(async (ctx, next) =>
    {
        if (ctx.User.Identity?.IsAuthenticated == true && !ctx.User.IsAccessToken() && ctx.User.MustChangePassword()
            && !TwoFactorPolicy.IsExempt(ctx.Request.Path.Value))
        {
            await Results.Problem(RequiredMessage, statusCode: StatusCodes.Status403Forbidden, title: RequiredTitle).ExecuteAsync(ctx);
            return;
        }
        await next(ctx);
    });
}
