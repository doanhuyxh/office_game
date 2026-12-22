using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Routing;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Options;
using OfficeHub.BuildingBlocks.Modules;
using OfficeHub.BuildingBlocks.Persistence;
using OfficeHub.BuildingBlocks.Security;
using OfficeHub.Modules.Assets.Contracts;
using OfficeHub.Modules.Assets.Features;
using OfficeHub.Modules.Assets.Infrastructure;

namespace OfficeHub.Modules.Assets;

public sealed class AssetsModule : IModule
{
    public string Name => "assets";

    public void Register(IServiceCollection services, IConfiguration config)
    {
        services.AddModuleDbContext<AssetsDbContext>(config, AssetsDbContext.Schema);
        services.AddSingleton<AssetClock>();
        services.AddScoped<AssetAccess>();
        services.AddScoped<AssetOps>();
        services.AddScoped<OfficeHub.Modules.Assets.Contracts.IServiceRenewals, ServiceRenewals>();
        services.AddHostedService<AssetsMigrator>();
        services.AddHostedService<AssetsMaintenanceJob>();
        services.AddFieldEncryption(config);
        services.AddEncryptedColumns<AssetsDbContext, Domain.SocialAccount>(nameof(Domain.SocialAccount.TokenEncrypted));
        services.AddEncryptedColumns<AssetsDbContext, Domain.SocialPage>(nameof(Domain.SocialPage.TokenEncrypted));
        services.AddOptions<FacebookSettings>().Bind(config.GetSection(FacebookSettings.Section));
        services.AddHttpClient(FacebookGraph.HttpClientName).ConfigureHttpClient((sp, c) =>
            c.Timeout = sp.GetRequiredService<IOptions<FacebookSettings>>().Value.HttpTimeout ?? Domain.SocialRules.GraphTimeout);
        // Facebook tải tệp từ file_url (S3) xong mới trả kết quả → lệnh đăng video cần timeout riêng ~10 phút
        services.AddHttpClient(FacebookGraph.VideoHttpClientName).ConfigureHttpClient((sp, c) =>
            c.Timeout = sp.GetRequiredService<IOptions<FacebookSettings>>().Value.VideoTimeout ?? Domain.SocialRules.VideoPublishTimeout);
        services.AddScoped<IFacebookGraph, FacebookGraph>();
        services.AddScoped<SocialService>();
        services.AddScoped<SocialCommentService>();
        services.AddSingleton<SocialPublishSignal>();
        services.AddHostedService<SocialPublishJob>();
        services.AddHostedService<SocialTokenCheckJob>();
        services.AddHostedService<SocialMediaCleanupJob>();
        services.AddOptions<YouTubeSettings>().Bind(config.GetSection(YouTubeSettings.Section));
        services.AddHttpClient(YouTubeApi.HttpClientName).ConfigureHttpClient(c => c.Timeout = Domain.YouTubeRules.HttpTimeout);
        services.AddScoped<YouTubeKeyScopeProbe>();
        services.AddScoped<YouTubeApi>();
        services.AddScoped<IYouTubeApi>(sp => sp.GetRequiredService<YouTubeApi>());
        services.AddScoped<IYouTubeKeyCheck>(sp => sp.GetRequiredService<YouTubeApi>());
        services.AddScoped<YouTubeService>();
        services.AddHostedService<YouTubeSyncJob>();
    }

    public void MapEndpoints(IEndpointRouteBuilder api)
    {
        var g = api.MapGroup("/assets").WithTags("Assets").RequireAuthorization();
        DeviceEndpoints.Map(g);
        ServiceEndpoints.Map(g);
        HoldingEndpoints.Map(g);
        ReviewEndpoints.Map(g);
        StocktakeEndpoints.Map(g);
        ExportEndpoints.Map(g);
        HandoverEndpoints.Map(g);
        AttachmentEndpoints.Map(g);
        SocialAccountEndpoints.Map(g);
        SocialPostEndpoints.Map(g);
        SocialPageEndpoints.Map(g);
        YouTubeChannelEndpoints.Map(g);
    }
}
