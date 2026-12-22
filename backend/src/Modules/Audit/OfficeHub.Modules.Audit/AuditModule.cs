using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Routing;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using OfficeHub.BuildingBlocks.Ai;
using OfficeHub.BuildingBlocks.Auditing;
using OfficeHub.BuildingBlocks.Modules;
using OfficeHub.BuildingBlocks.Persistence;
using OfficeHub.BuildingBlocks.Security;
using OfficeHub.Modules.Audit.Features;
using OfficeHub.Modules.Audit.Infrastructure;

namespace OfficeHub.Modules.Audit;

public sealed class AuditModule : IModule
{
    public string Name => "audit";

    public void Register(IServiceCollection services, IConfiguration config)
    {
        services.AddModuleDbContext<AuditDbContext>(config, AuditDbContext.Schema);
        services.AddSingleton<AiAuditQueue>();
        services.AddTransient<IStartupFilter, AiAuditStartupFilter>();
        services.AddHostedService<AuditMigrator>();
        services.AddHostedService<AiAuditWriter>();
        services.AddHostedService<AiAlertMonitor>();
        services.AddFieldEncryption(config);
        services.AddScoped<AgentTranscriptStore>();
        services.AddHostedService<AgentTranscriptCleanup>();
        services.AddSingleton<ChangeAuditQueue>();
        services.AddSingleton<IChangeAuditSink>(sp => sp.GetRequiredService<ChangeAuditQueue>());
        services.AddHostedService<ChangeAuditWriter>();
    }

    public void MapEndpoints(IEndpointRouteBuilder api)
    {
        var g = api.MapGroup("/audit").WithTags("Audit").RequireAuthorization();
        g.MapGet("/_status", () => TypedResults.Ok(new { module = "Audit", status = "nhật ký AI" }));
        AiRequestEndpoints.Map(g);
        AiUsageEndpoints.Map(g);
        AiAlertEndpoints.Map(g);
        AiAlertSettingsEndpoints.Map(g);
        ChangeEndpoints.Map(g);
        AiSessionUsageEndpoints.Map(api.MapGroup("/ai-usage").WithTags("Audit").RequireAuthorization());
        AiSessionUsageEndpoints.MapInternal(api.MapGroup("/audit/internal").WithTags("Audit").AllowAnonymous()
            .WithMetadata(new Microsoft.AspNetCore.Mvc.RequestSizeLimitAttribute(AiUsageRoute.MaxBodyBytes + 16 * 1024)));
        AgentTranscriptEndpoints.MapInternal(api.MapGroup("/audit/internal").WithTags("Audit").AllowAnonymous()
            .WithMetadata(new Microsoft.AspNetCore.Mvc.RequestSizeLimitAttribute(AgentTranscriptRoute.MaxBodyBytes + 64 * 1024)));
        AgentTranscriptEndpoints.Map(api.MapGroup("/agent-transcripts").WithTags("Audit").RequireAuthorization());
    }
}
