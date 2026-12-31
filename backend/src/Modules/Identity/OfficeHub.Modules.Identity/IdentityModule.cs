using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Authentication.Cookies;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Routing;
using Microsoft.Extensions.Configuration;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using OfficeHub.BuildingBlocks.Auth;
using OfficeHub.BuildingBlocks.Caching;
using OfficeHub.BuildingBlocks.Modules;
using OfficeHub.BuildingBlocks.Persistence;
using OfficeHub.Modules.Identity.Contracts;
using OfficeHub.Modules.Identity.Domain;
using OfficeHub.Modules.Identity.Features.Auth;
using OfficeHub.Modules.Identity.Features.OAuth;
using OfficeHub.BuildingBlocks.Configuration;
using OfficeHub.Modules.Identity.Infrastructure;

namespace OfficeHub.Modules.Identity;

public sealed class IdentityModule : IModule
{
    public string Name => "identity";

    public void Register(IServiceCollection services, IConfiguration config)
    {
        services.AddModuleDbContext<OfficeIdentityDbContext>(config, OfficeIdentityDbContext.Schema);
        services.AddOfficeHubCache();
        services.AddSingleton<AuthCacheInvalidator>();
        services.AddSingleton<AuthCacheSaveChangesInterceptor>();
        services.AddScoped<AuthCache>();
        services.ConfigureDbContext<OfficeIdentityDbContext>((sp, o) => o.AddInterceptors(sp.GetRequiredService<AuthCacheSaveChangesInterceptor>()));

        services.AddAuthentication(AccessTokenAuth.SelectorScheme)
            .AddPolicyScheme(AccessTokenAuth.SelectorScheme, "Cookie hoặc token AI", o => o.ForwardDefaultSelector = ctx =>
                AccessTokenAuth.HasBearerToken(ctx.Request.Headers.Authorization.ToString()) ? AccessTokenAuth.Scheme : AuthCookie.Scheme)
            .AddScheme<AuthenticationSchemeOptions, AccessTokenHandler>(AccessTokenAuth.Scheme, null)
            .AddIdentityCookies(c =>
            {
                c.ApplicationCookie!.Configure(AuthCookie.Configure);
                c.TwoFactorUserIdCookie!.Configure(AuthCookie.ConfigureTwoFactor);
            });

        services.AddOptions<CookieAuthenticationOptions>(IdentityConstants.ApplicationScheme).Configure<RuntimeConfig, TimeProvider>((o, runtime, clock) =>
        {
            var inner = o.Events.OnSigningIn;
            o.Events.OnSigningIn = async ctx =>
            {
                var issued = ctx.Properties.IssuedUtc ?? clock.GetUtcNow();
                if (SessionRules.ReadLoginAt(ctx.Properties.Items) is null) SessionRules.WriteLoginAt(ctx.Properties.Items, issued);
                if (SessionRules.ReadSessionId(ctx.Properties.Items) is null) SessionRules.WriteSessionId(ctx.Properties.Items, Guid.CreateVersion7());
                ctx.Properties.ExpiresUtc = issued + runtime.Session.Idle;
                await inner(ctx);
            };
        });

        services.AddIdentityCore<AppUser>(o =>
            {
                o.User.RequireUniqueEmail = false;
                o.Tokens.PasswordResetTokenProvider = PasswordResetTokens.ResetProvider;
            })
            .AddRoles<IdentityRole<Guid>>()
            .AddEntityFrameworkStores<OfficeIdentityDbContext>()
            .AddUserManager<AppUserManager>()
            .AddErrorDescriber<ViIdentityErrorDescriber>()
            .AddSignInManager()
            .AddClaimsPrincipalFactory<AppClaimsFactory>()
            .AddDefaultTokenProviders()
            .AddTokenProvider<ResetTokenProvider>(PasswordResetTokens.ResetProvider);

        // Mặc định Identity chỉ kiểm tra security stamp mỗi 30 phút → đặt kiểm tra ở mọi request
        services.Replace(ServiceDescriptor.Scoped<ISecurityStampValidator, CachedSecurityStampValidator>());

        services.Configure<DataProtectionTokenProviderOptions>(o => o.TokenLifespan = TimeSpan.FromHours(72));
        services.AddScoped<UserSessions>();
        services.AddScoped<NewSignInAlert>();
        services.AddHostedService<SessionCleaner>();
        services.AddScoped<AccountService>();
        services.AddScoped<IAccountService>(sp => sp.GetRequiredService<AccountService>());
        services.AddValidatedOptions<AccessTokenSettings>(config, AccessTokenSettings.Section);
        services.AddAuthRateLimits();
        services.AddScoped<IAttemptStore, DbAttemptStore>();
        services.AddScoped(sp => new LoginThrottle(sp.GetRequiredService<IAttemptStore>(), sp.GetRequiredService<RuntimeConfig>().Password));
        services.AddHostedService<PasswordResetMailer>();
        services.AddCors(o => o.AddPolicy(OAuthEndpoints.CorsPolicy, p => p.AllowAnyOrigin().AllowAnyHeader().WithMethods("POST")));

        services.AddHostedService<IdentitySeeder>();
    }

    public void MapEndpoints(IEndpointRouteBuilder api)
    {
        AuthEndpoints.Map(api);
        PasswordEndpoints.Map(api);
        AccessTokenEndpoints.Map(api);
        AvatarEndpoints.Map(api);
        PreferenceEndpoints.Map(api);
        TwoFactorEndpoints.Map(api);
        SessionEndpoints.Map(api);
        OAuthEndpoints.Map(api);
    }
}
