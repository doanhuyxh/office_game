using System.Diagnostics;
using System.Text.Json;
using ModelContextProtocol.Protocol;

namespace OfficeHub.Mcp.Infrastructure;

internal static class ToolCallObserver
{
    public static async Task<CallToolResult> RunAsync(IServiceProvider? services, string? tool, IDictionary<string, JsonElement>? args,
        Func<Task<CallToolResult>> run)
    {
        OfficeHubApi.CurrentTool.Value = tool;
        var started = Stopwatch.GetTimestamp();
        var result = await run();
        if (services?.GetService<IHttpContextAccessor>()?.HttpContext is { } http)
            services.GetService<BotPresenceReporter>()?.Report(http.Request.Headers.Authorization.ToString(), http.Connection.RemoteIpAddress?.ToString(), tool, args,
                ok: result.IsError != true);

        services?.GetService<ILogger<OfficeHubApi>>()?.LogInformation("MCP tool {Tool} {Outcome} trong {Ms} ms",
            tool, result.IsError == true ? "lỗi" : "xong", (int)Stopwatch.GetElapsedTime(started).TotalMilliseconds);
        return result;
    }
}
