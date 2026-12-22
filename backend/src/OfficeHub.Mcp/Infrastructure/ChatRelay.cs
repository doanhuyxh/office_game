using System.Net.Http.Headers;
using System.Text;
using System.Text.Json.Nodes;
using Microsoft.Extensions.Options;
using OfficeHub.BuildingBlocks.Configuration;
using OfficeHub.BuildingBlocks.Office;

namespace OfficeHub.Mcp.Infrastructure;

public sealed class ChatRelay(IHttpClientFactory http, IOptions<ChatSettings> chat, ILogger<ChatRelay> log)
{
    public async Task<bool> PublishAsync(JsonNode sendResult, CancellationToken ct)
    {
        if (string.IsNullOrEmpty(chat.Value.McpRealtimeKey)) return false;
        try
        {
            using var req = new HttpRequestMessage(HttpMethod.Post, ChatRelayRoute.Path)
            {
                Content = new StringContent(sendResult.ToJsonString(), Encoding.UTF8, new MediaTypeHeaderValue("application/json")),
            };
            req.Headers.Add(BotActivityRoute.KeyHeader, chat.Value.McpRealtimeKey);
            using var res = await http.CreateClient(BotPresenceReporter.RealtimeClientName).SendAsync(req, ct);
            if (res.IsSuccessStatusCode) return true;
            log.LogWarning("Chuyển tin chat của bot sang Realtime: {Status}", (int)res.StatusCode);
        }
        catch (Exception e) when (e is not OperationCanceledException)
        {
            log.LogWarning("Chuyển tin chat của bot sang Realtime thất bại: {Message}", e.Message);
        }
        return false;
    }
}
