using System.Diagnostics;
using System.Text.Json;
using ModelContextProtocol.Protocol;

namespace OfficeHub.Mcp.Infrastructure;

/// <summary>
/// Việc chung quanh MỘT lần chạy tool: tên tool → header <c>X-Mcp-Tool</c> (audit của Api, qua <see cref="OfficeHubApi.CurrentTool"/>), báo
/// <see cref="BotPresenceReporter"/> (bong bóng / luồng hoạt động 3D) và log thời gian chạy. Dùng ở call-tool filter (Program.cs) và cho từng
/// tool con gọi trong <c>execute</c> của Code Mode (TEST-272) — filter của SDK không chạy cho lời gọi lồng.
/// </summary>
internal static class ToolCallObserver
{
    /// <summary>
    /// Chạy <paramref name="run"/> với <see cref="OfficeHubApi.CurrentTool"/> = <paramref name="tool"/>. Là phương thức async riêng nên giá trị
    /// AsyncLocal gán ở đây chỉ sống trong lần gọi này — nhiều tool con chạy song song không ghi đè tên của nhau, và tên "execute" của lời gọi
    /// cha giữ nguyên sau khi tool con xong.
    /// </summary>
    public static async Task<CallToolResult> RunAsync(IServiceProvider? services, string? tool, IDictionary<string, JsonElement>? args,
        Func<Task<CallToolResult>> run)
    {
        OfficeHubApi.CurrentTool.Value = tool;
        var started = Stopwatch.GetTimestamp();
        var result = await run();
        if (services?.GetService<IHttpContextAccessor>()?.HttpContext is { } http)
            services.GetService<BotPresenceReporter>()?.Report(http.Request.Headers.Authorization.ToString(), http.Connection.RemoteIpAddress?.ToString(), tool, args,
                ok: result.IsError != true); // tool lỗi vẫn phát sự kiện "tool" (ok=false) vào luồng hoạt động; bong bóng / presence thì chỉ khi thành công

        services?.GetService<ILogger<OfficeHubApi>>()?.LogInformation("MCP tool {Tool} {Outcome} trong {Ms} ms",
            tool, result.IsError == true ? "lỗi" : "xong", (int)Stopwatch.GetElapsedTime(started).TotalMilliseconds);
        return result;
    }
}
