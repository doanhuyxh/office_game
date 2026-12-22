using System.Security.Claims;
using Microsoft.Extensions.DependencyInjection;

namespace OfficeHub.BuildingBlocks.Auth;

public static class AuthPolicies
{
    public const string Hr = "hr";
    public const string Manager = "manager";
    public const string Admin = "admin";

    public static IServiceCollection AddOfficeHubAuthorization(this IServiceCollection services)
    {
        services.AddAuthorizationBuilder()
            .AddPolicy(Hr, p => p.RequireRole(Roles.Admin, Roles.Hr))
            .AddPolicy(Manager, p => p.RequireRole(Roles.Admin, Roles.Hr, Roles.Manager))
            .AddPolicy(Admin, p => p.RequireRole(Roles.Admin));
        return services;
    }

    public static Guid? GetUserId(this ClaimsPrincipal user) =>
        Guid.TryParse(user.FindFirstValue(ClaimTypes.NameIdentifier), out var id) ? id : null;

    public static bool IsHr(this ClaimsPrincipal user) => user.IsInRole(Roles.Admin) || user.IsInRole(Roles.Hr);
}
