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

/// <summary>
/// Tài sản công ty: thiết bị (máy tính, màn hình…) và dịch vụ / tài khoản phần mềm (Figma, Google Workspace…). Cấp phát / thu hồi, nhắc bảo hành
/// và gia hạn, thu hồi khi nhân viên nghỉ việc, rà soát quyền định kỳ, kiểm kê, xuất Excel. Không lưu mật khẩu.
/// Tài khoản mạng xã hội (Facebook Business Manager): bàn giao cho nhân viên, đăng bài lên Fanpage (token System User mã hoá).
/// Kênh YouTube (TEST-297): bàn giao, số liệu kênh + video công khai đồng bộ bằng YouTube Data API (API key, không OAuth).
/// </summary>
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
        // Mạng xã hội (Facebook BM): token mã hoá bằng Encryption__Key, gọi Graph API, job đăng bài
        services.AddFieldEncryption(config);
        // Cột mã hoá → job xoay khoá mã hoá lại (TEST-17)
        services.AddEncryptedColumns<AssetsDbContext, Domain.SocialAccount>(nameof(Domain.SocialAccount.TokenEncrypted));
        services.AddEncryptedColumns<AssetsDbContext, Domain.SocialPage>(nameof(Domain.SocialPage.TokenEncrypted));
        services.AddOptions<FacebookSettings>().Bind(config.GetSection(FacebookSettings.Section));
        services.AddHttpClient(FacebookGraph.HttpClientName).ConfigureHttpClient((sp, c) =>
            c.Timeout = sp.GetRequiredService<IOptions<FacebookSettings>>().Value.HttpTimeout ?? Domain.SocialRules.GraphTimeout);
        // Đăng video bằng file_url: Facebook tải tệp từ S3 rồi mới trả kết quả → timeout riêng ~10 phút (TEST-209)
        services.AddHttpClient(FacebookGraph.VideoHttpClientName).ConfigureHttpClient((sp, c) =>
            c.Timeout = sp.GetRequiredService<IOptions<FacebookSettings>>().Value.VideoTimeout ?? Domain.SocialRules.VideoPublishTimeout);
        services.AddScoped<IFacebookGraph, FacebookGraph>();
        services.AddScoped<SocialService>();
        services.AddScoped<SocialCommentService>();
        services.AddSingleton<SocialPublishSignal>();
        services.AddHostedService<SocialPublishJob>();
        services.AddHostedService<SocialTokenCheckJob>();
        services.AddHostedService<SocialMediaCleanupJob>();
        // Kênh YouTube (TEST-297): chỉ đọc dữ liệu công khai bằng API key (tuỳ chọn — thiếu khoá vẫn chạy, không đồng bộ)
        services.AddOptions<YouTubeSettings>().Bind(config.GetSection(YouTubeSettings.Section));
        services.AddHttpClient(YouTubeApi.HttpClientName).ConfigureHttpClient(c => c.Timeout = Domain.YouTubeRules.HttpTimeout);
        services.AddScoped<YouTubeKeyScopeProbe>(); // dò quyền hạn của khoá sau nút Kiểm tra (TEST-299)
        services.AddScoped<YouTubeApi>();
        services.AddScoped<IYouTubeApi>(sp => sp.GetRequiredService<YouTubeApi>());
        services.AddScoped<IYouTubeKeyCheck>(sp => sp.GetRequiredService<YouTubeApi>()); // nút "Kiểm tra" ở Hệ thống → Cấu hình (TEST-298)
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
