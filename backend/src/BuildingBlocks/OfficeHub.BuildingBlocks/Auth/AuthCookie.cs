using Microsoft.AspNetCore.Authentication.Cookies;
using Microsoft.AspNetCore.Http;

namespace OfficeHub.BuildingBlocks.Auth;

public static class AuthCookie
{
    public const string Scheme = "Identity.Application";
    public const string CookieName = "officehub.auth";
    public const string TwoFactorCookieName = "officehub.2fa";

    public static void Configure(CookieAuthenticationOptions o)
    {
        o.Cookie.Name = CookieName;
        o.Cookie.HttpOnly = true;
        o.Cookie.SameSite = SameSiteMode.Lax;
        o.Cookie.SecurePolicy = CookieSecurePolicy.SameAsRequest;
        o.ExpireTimeSpan = TimeSpan.FromDays(7);
        o.SlidingExpiration = true;
        o.Events.OnRedirectToLogin = ctx => { ctx.Response.StatusCode = StatusCodes.Status401Unauthorized; return Task.CompletedTask; };
        o.Events.OnRedirectToAccessDenied = ctx => { ctx.Response.StatusCode = StatusCodes.Status403Forbidden; return Task.CompletedTask; };
    }

    public static void ConfigureTwoFactor(CookieAuthenticationOptions o)
    {
        o.Cookie.Name = TwoFactorCookieName;
        o.Cookie.HttpOnly = true;
        o.Cookie.SameSite = SameSiteMode.Lax;
        o.Cookie.SecurePolicy = CookieSecurePolicy.SameAsRequest;
        o.ExpireTimeSpan = TimeSpan.FromMinutes(5);
        o.SlidingExpiration = false;
        o.Events.OnRedirectToLogin = ctx => { ctx.Response.StatusCode = StatusCodes.Status401Unauthorized; return Task.CompletedTask; };
    }
}

public static class Roles
{
    public const string Admin = "admin";
    public const string Hr = "hr";
    public const string Manager = "manager";
    public const string Employee = "employee";
    public static readonly string[] All = [Admin, Hr, Manager, Employee];
}

public static class ClaimNames
{
    public const string FullName = "full_name";
    public const string MustChangePassword = "must_change_password";
    public const string MustSetupTwoFactor = "must_setup_2fa";
    public const string SessionId = "sid";
}
