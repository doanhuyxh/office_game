using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Routing;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using OfficeHub.BuildingBlocks.Configuration;
using OfficeHub.BuildingBlocks.Modules;
using OfficeHub.BuildingBlocks.Persistence;
using OfficeHub.Modules.Chat.Features;
using OfficeHub.Modules.Chat.Infrastructure;

namespace OfficeHub.Modules.Chat;

public sealed class ChatModule : IModule
{
    public string Name => "chat";

    public void Register(IServiceCollection services, IConfiguration config)
    {
        services.AddModuleDbContext<ChatDbContext>(config, ChatDbContext.Schema);
        services.AddValidatedOptions<ChatSettings>(config, ChatSettings.Section);
        services.AddSingleton<ChatRooms>();
        services.AddSingleton<ChatThrottle>();
        services.AddScoped<ChatStore>();
        services.AddScoped<ChatGroups>();
        services.AddScoped<ChatHistory>();
        services.AddScoped<OfficeHub.Modules.Meetings.Contracts.IMeetingRoomChannel, MeetingRoomChannel>();
        services.AddHostedService<ChatMigrator>();
    }

    public void MapEndpoints(IEndpointRouteBuilder api)
    {
        var g = api.MapGroup("/chat").WithTags("Chat");
        ChatEndpoints.Map(g.MapGroup("").RequireAuthorization());
        ConversationSettingsEndpoints.Map(g.MapGroup("").RequireAuthorization());
        InternalEndpoints.Map(g.MapGroup("/internal").AllowAnonymous().WithMetadata(new Microsoft.AspNetCore.Mvc.RequestSizeLimitAttribute(16 * 1024)));
    }
}
