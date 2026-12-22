using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Routing;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using OfficeHub.BuildingBlocks.Modules;
using OfficeHub.BuildingBlocks.Persistence;
using OfficeHub.Modules.Meetings.Features;
using OfficeHub.Modules.Meetings.Infrastructure;

namespace OfficeHub.Modules.Meetings;

public sealed class MeetingsModule : IModule
{
    public string Name => "meetings";

    public void Register(IServiceCollection services, IConfiguration config)
    {
        services.AddModuleDbContext<MeetingsDbContext>(config, MeetingsDbContext.Schema);
        services.AddSingleton<MeetingRooms>();
        services.AddHostedService<MeetingsMigrator>();
        services.AddHostedService<AgentMeetingExpiryJob>();
        services.AddScoped<AgentMeetingTurnService>();
        services.AddScoped<OfficeHub.Modules.Meetings.Contracts.IAgentMeetingTurns>(sp => sp.GetRequiredService<AgentMeetingTurnService>());
    }

    public void MapEndpoints(IEndpointRouteBuilder api)
    {
        var g = api.MapGroup("/meetings").WithTags("Meetings").RequireAuthorization();
        BookingEndpoints.Map(g);
        AgentMeetingEndpoints.Map(g);
        AgentMeetingLiveEndpoints.Map(api.MapGroup("/meetings/internal").WithTags("Meetings").AllowAnonymous()
            .WithMetadata(new Microsoft.AspNetCore.Mvc.RequestSizeLimitAttribute(16 * 1024)));
    }
}
