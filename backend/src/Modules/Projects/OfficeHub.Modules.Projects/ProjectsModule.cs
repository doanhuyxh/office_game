using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Routing;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using OfficeHub.BuildingBlocks.Modules;
using OfficeHub.BuildingBlocks.Persistence;
using OfficeHub.Modules.Projects.Contracts;
using OfficeHub.Modules.Projects.Features;
using OfficeHub.Modules.Projects.Infrastructure;

namespace OfficeHub.Modules.Projects;

public sealed class ProjectsModule : IModule
{
    public string Name => "projects";

    public void Register(IServiceCollection services, IConfiguration config)
    {
        services.AddModuleDbContext<ProjectsDbContext>(config, ProjectsDbContext.Schema);
        services.AddSingleton<ProjectClock>();
        services.AddScoped<ProjectAccess>();
        services.AddScoped<EffortCalculator>();
        services.AddScoped<ProjectFinance>();
        services.AddScoped<BotStreakGuard>();
        services.AddScoped<IProjectDirectory, ProjectDirectory>();
        services.AddScoped<ICommentFileLookup, CommentFileLookup>();
        UploadLinkEndpoints.AddRateLimit(services);
        WikiShareEndpoints.AddServices(services);
        services.AddHostedService<ProjectsMigrator>();
        services.AddHostedService<TaskReminderJob>();
        services.AddHostedService<AllocationFreezeJob>();
    }

    public void MapEndpoints(IEndpointRouteBuilder api)
    {
        var g = api.MapGroup("/projects").WithTags("Projects").RequireAuthorization();
        TaskEndpoints.Map(g);
        CommentFileEndpoints.Map(g);
        UploadLinkEndpoints.Map(g);
        BulkTaskEndpoints.Map(g);
        TaskFollowerEndpoints.Map(g);
        TaskColumnEndpoints.Map(g);
        ActivityFeedEndpoints.Map(g);
        AgentSettingsEndpoints.Map(g);
        MilestoneEndpoints.Map(g);
        MilestoneFileEndpoints.Map(g);
        ChangeRequestEndpoints.Map(g);
        WikiEndpoints.Map(g);
        WikiShareEndpoints.Map(g);
        ProjectAppendixEndpoints.Map(g);
        ProjectEndpoints.Map(g);
        UploadLinkEndpoints.MapPublic(api.MapGroup("/projects/public/upload-links").WithTags("Projects").AllowAnonymous()
            .RequireRateLimiting(UploadLinkEndpoints.RateLimitPolicy));
        WikiShareEndpoints.MapPublic(api.MapGroup("/projects/public/wiki-shares").WithTags("Projects").AllowAnonymous()
            .RequireRateLimiting(WikiShareEndpoints.RateLimitPolicy));
        BotWaitingEndpoints.Map(api.MapGroup("/projects/internal").WithTags("Projects").AllowAnonymous()
            .WithMetadata(new Microsoft.AspNetCore.Mvc.RequestSizeLimitAttribute(16 * 1024)));
    }
}
