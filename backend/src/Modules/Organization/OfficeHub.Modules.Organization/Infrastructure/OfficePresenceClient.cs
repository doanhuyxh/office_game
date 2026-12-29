using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;
using OfficeHub.BuildingBlocks.Configuration;
using OfficeHub.BuildingBlocks.Office;

namespace OfficeHub.Modules.Organization.Infrastructure;

internal sealed class OfficeRealtimeSettings
{
    public const string Section = "Realtime";
    public string BaseUrl { get; set; } = "http://localhost:5090";
}

internal interface IOfficePresenceClient
{
    Task<IReadOnlyList<OfficePresenceItem>?> GetAsync(CancellationToken ct);
}

internal sealed class OfficePresenceClient(IHttpClientFactory factory, IOptions<ChatSettings> chat, ILogger<OfficePresenceClient> log) : IOfficePresenceClient
{
    public const string HttpClientName = "officehub-realtime";
    public static readonly TimeSpan Timeout = TimeSpan.FromMilliseconds(1500);

    public async Task<IReadOnlyList<OfficePresenceItem>?> GetAsync(CancellationToken ct)
    {
        try
        {
            using var req = new HttpRequestMessage(HttpMethod.Get, OfficePresenceRoute.Path);
            req.Headers.Add(BotActivityRoute.KeyHeader, chat.Value.ApiRealtimeKey);
            using var client = factory.CreateClient(HttpClientName);
            using var res = await client.SendAsync(req, ct);
            if (res.IsSuccessStatusCode) return await res.Content.ReadFromJsonAsync<List<OfficePresenceItem>>(ct);
            log.LogWarning("Realtime trả {Status} khi hỏi ai đang ở văn phòng", (int)res.StatusCode);
        }
        catch (Exception ex) when (ex is HttpRequestException or JsonException || (ex is OperationCanceledException && !ct.IsCancellationRequested))
        {
            log.LogWarning("Không hỏi được Realtime ai đang ở văn phòng: {Message}", ex.Message);
        }
        return null;
    }
}

internal static class OfficePresenceRegistration
{
    public static void AddOfficePresenceClient(this IServiceCollection services, IConfiguration config)
    {
        var baseUrl = config.GetSection(OfficeRealtimeSettings.Section).Get<OfficeRealtimeSettings>()?.BaseUrl;
        if (string.IsNullOrWhiteSpace(baseUrl)) baseUrl = new OfficeRealtimeSettings().BaseUrl;
        services.AddOptions<ChatSettings>().Bind(config.GetSection(ChatSettings.Section));
        services.AddHttpClient(OfficePresenceClient.HttpClientName, c => { c.BaseAddress = new Uri(baseUrl); c.Timeout = OfficePresenceClient.Timeout; })
            .ConfigurePrimaryHttpMessageHandler(() => new SocketsHttpHandler { UseCookies = false }).RemoveAllLoggers();
        services.AddScoped<IOfficePresenceClient, OfficePresenceClient>();
    }
}
