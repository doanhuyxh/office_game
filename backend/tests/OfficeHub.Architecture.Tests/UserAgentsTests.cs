using OfficeHub.BuildingBlocks.Http;

namespace OfficeHub.Architecture.Tests;

/// <summary>Đọc User-Agent dùng chung (TEST-290): làm sạch, bóc phần bọc OfficeHub.Mcp, nhãn thiết bị.</summary>
public sealed class UserAgentsTests
{
    [Fact]
    public void Clean_strips_control_chars_and_cuts()
    {
        Assert.Null(UserAgents.Clean(null));
        Assert.Null(UserAgents.Clean("  "));
        Assert.Equal("Mozilla/5.0 x", UserAgents.Clean("Mozilla/5.0\n x"));
        Assert.Equal(UserAgents.MaxLength, UserAgents.Clean(new string('a', 1000))!.Length);
    }

    [Theory]
    [InlineData("OfficeHub.Mcp (claude-code/2.1.3 (external, cli))", "claude-code/2.1.3 (external, cli)")]
    [InlineData("OfficeHub.Mcp (python-httpx/0.27.0)", "python-httpx/0.27.0")]
    [InlineData("OfficeHub.Mcp ()", null)]
    [InlineData("OfficeHub.Mcp (bot presence", "OfficeHub.Mcp (bot presence")]
    [InlineData("node", "node")]
    [InlineData(null, null)]
    public void Original_unwraps_mcp(string? ua, string? expected) => Assert.Equal(expected, UserAgents.Original(ua));

    [Theory]
    [InlineData("claude-code/2.1.3 (external, cli)", "Claude Code 2.1")]
    [InlineData("claude-cli/2.0.14 (external, cli) darwin", "Claude Code 2.0 · macOS")]
    [InlineData("OfficeHub.Mcp (claude-code/2.1.3 (external, cli))", "Claude Code 2.1")]
    [InlineData("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Claude/0.14.10 Chrome/138.0.7204.251 Electron/37.6.0 Safari/537.36",
        "Claude Desktop 0.14 · macOS")]
    [InlineData("Claude-User", "Claude")]
    [InlineData("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0.0.0 Safari/537.36",
        "Chrome 142 · Windows")]
    [InlineData("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0.0.0 Safari/537.36 Edg/142.0.3595.53",
        "Edge 142 · Windows")]
    [InlineData("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15",
        "Safari 18.1 · macOS")]
    [InlineData("Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1",
        "Safari 18.1 · iOS")]
    [InlineData("Mozilla/5.0 (X11; Ubuntu; Linux x86_64; rv:133.0) Gecko/20100101 Firefox/133.0", "Firefox 133 · Linux")]
    [InlineData("Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0.0.0 Mobile Safari/537.36",
        "Chrome 142 · Android")]
    [InlineData("node", "Node.js")]
    [InlineData("node-fetch/1.0 (+https://github.com/bitinn/node-fetch)", "Node.js")]
    [InlineData("undici", "Node.js")]
    [InlineData("python-httpx/0.27.0", "python-httpx")]
    [InlineData("python-requests/2.32.3", "python-requests")]
    [InlineData("curl/8.9.1", "curl")]
    [InlineData("Cursor/1.2.3 (some details)", "Cursor/1.2.3")]
    [InlineData(UserAgents.McpInternal, "OfficeHub MCP (nội bộ)")]
    [InlineData("", null)]
    [InlineData(null, null)]
    [InlineData("OfficeHub.Mcp ()", null)]
    public void Label(string? ua, string? expected) => Assert.Equal(expected, UserAgents.Label(ua));

    [Fact]
    public void Mcp_internal_calls_are_recognised()
    {
        Assert.True(UserAgents.IsMcpInternal(UserAgents.McpInternal));
        Assert.Equal(UserAgents.McpInternal, UserAgents.Original(UserAgents.McpInternal));
        Assert.False(UserAgents.IsMcpInternal("OfficeHub.Mcp (claude-code/2.1.3)"));
        Assert.False(UserAgents.IsMcpInternal(null));
    }

    [Fact]
    public void Label_of_unknown_is_cut()
    {
        Assert.Equal(UserAgents.MaxLabel, UserAgents.Label(new string('x', 200))!.Length);
    }
}
