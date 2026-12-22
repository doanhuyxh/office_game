using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Routing;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using OfficeHub.BuildingBlocks.Modules;
using OfficeHub.BuildingBlocks.Persistence;
using OfficeHub.BuildingBlocks.Security;
using OfficeHub.Modules.Notification.Contracts;
using OfficeHub.Modules.Notification.Features;
using OfficeHub.Modules.Notification.Infrastructure;

namespace OfficeHub.Modules.Notification;

public sealed class NotificationModule : IModule
{
    public string Name => "notifications";

    public void Register(IServiceCollection services, IConfiguration config)
    {
        services.AddModuleDbContext<NotificationDbContext>(config, NotificationDbContext.Schema);
        services.AddSingleton<FirebaseProvider>();
        services.AddScoped<IPushSender, PushSender>();
        services.AddScoped<INotifier, Notifier>();
        services.AddFieldEncryption(config);
        services.AddEncryptedColumns<NotificationDbContext, Domain.Webhook>(nameof(Domain.Webhook.SecretEncrypted));
        services.AddScoped<IWebhookPublisher, WebhookPublisher>();
        services.AddHttpClient(WebhookDispatcher.ClientName)
            .ConfigurePrimaryHttpMessageHandler(sp => WebhookDispatcher.CreateHandler(
                allowPrivate: sp.GetRequiredService<Microsoft.Extensions.Hosting.IHostEnvironment>().EnvironmentName == "Development"));
        // URL Bot API của Telegram chứa token → tắt log của HttpClient này
        services.AddHttpClient(TelegramClient.ClientName).RemoveAllLoggers();
        services.AddSingleton<TelegramClient>();
        services.AddScoped<ITelegramWakeup, TelegramWakeup>();
        services.AddScoped<INotificationChannel, BellChannel>();
        services.AddScoped<INotificationChannel, EmailChannel>();
        services.AddScoped<INotificationChannel, PushChannel>();
        services.AddScoped<INotificationChannel, WebhookChannel>();
        services.AddScoped<INotificationChannel, TelegramChannel>();
        services.AddScoped<IEmailOutbox, EmailOutbox>();
        services.AddHostedService<NotificationMigrator>();
        services.AddHostedService<EmailDispatcher>();
        services.AddHostedService<WebhookDispatcher>();
        services.AddHostedService<TelegramDispatcher>();
    }

    public void MapEndpoints(IEndpointRouteBuilder api)
    {
        var g = api.MapGroup("/notifications").WithTags("Notification").RequireAuthorization();
        NotificationEndpoints.Map(g);
        WebhookEndpoints.Map(g.MapGroup("/webhook"));
        ChannelEndpoints.Map(api.MapGroup("/system/notification-channels").WithTags("System").RequireAuthorization(OfficeHub.BuildingBlocks.Auth.AuthPolicies.Admin));
    }
}
