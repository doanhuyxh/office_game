using System.Text.RegularExpressions;

namespace OfficeHub.BuildingBlocks.Http;

public static partial class UserAgents
{
    public const int MaxLength = 300;
    public const int MaxLabel = 40;
    public const string McpPrefix = "OfficeHub.Mcp (";
    public const string McpInternal = "OfficeHub.Mcp/internal";

    public static bool IsMcpInternal(string? ua) => ua?.Trim().StartsWith("OfficeHub.Mcp/", StringComparison.Ordinal) == true;

    public static string? Clean(string? ua)
    {
        if (string.IsNullOrWhiteSpace(ua)) return null;
        var s = new string(ua.Where(c => !char.IsControl(c)).ToArray()).Trim();
        if (s.Length == 0) return null;
        return s.Length > MaxLength ? s[..MaxLength] : s;
    }

    public static string? Original(string? ua)
    {
        var s = ua?.Trim();
        if (s is not null && s.StartsWith(McpPrefix, StringComparison.Ordinal) && s.EndsWith(')'))
            s = s[McpPrefix.Length..^1];
        return Clean(s);
    }

    public static string? Browser(string? ua) => Original(ua) is { } s ? App(s) ?? s.Split(' ', 2)[0] : null;

    public static string? Platform(string? ua) => Original(ua) is { } s ? Os(s) : null;

    public static string? Label(string? ua)
    {
        var s = Original(ua);
        if (s is null) return null;
        var os = Os(s);
        var app = App(s);
        if (app is null)
        {
            var head = s.Split(' ', 2)[0];
            return head.Length > MaxLabel ? head[..MaxLabel] : head;
        }
        return os is null ? app : $"{app} · {os}";
    }

    private static string? App(string s)
    {
        // Ứng dụng AI trước (Claude Desktop là Electron: UA có cả Chrome/…).
        if ((Product(s, "claude-code") ?? Product(s, "claude-cli")) is { } cc) return Named("Claude Code", cc);
        if (Product(s, "Claude") is { } desk && s.Contains("Electron/", StringComparison.Ordinal)) return Named("Claude Desktop", desk);
        if (s.StartsWith("Claude-User", StringComparison.OrdinalIgnoreCase)) return "Claude";
        if (s.StartsWith("Mozilla/", StringComparison.Ordinal))
        {
            if ((Product(s, "Edg") ?? Product(s, "EdgA") ?? Product(s, "EdgiOS")) is { } edge) return Named("Edge", Major(edge));
            if (Product(s, "OPR") is { } opera) return Named("Opera", Major(opera));
            if ((Product(s, "Firefox") ?? Product(s, "FxiOS")) is { } ff) return Named("Firefox", Major(ff));
            if (Product(s, "CriOS") is { } crios) return Named("Chrome", Major(crios));
            if (Product(s, "Chrome") is { } chrome) return Named("Chrome", Major(chrome));
            if (s.Contains("Safari/", StringComparison.Ordinal)) return Named("Safari", Product(s, "Version"));
            return null;
        }
        var head = s.Split([' ', '/'], 2)[0];
        if (head == "OfficeHub.Mcp") return "OfficeHub MCP (nội bộ)";
        if (head.Equals("node", StringComparison.OrdinalIgnoreCase) || head is "node-fetch" or "undici") return "Node.js";
        return KnownLibraries.FirstOrDefault(l => head.Equals(l, StringComparison.OrdinalIgnoreCase));
    }

    private static readonly string[] KnownLibraries =
        ["python-httpx", "python-requests", "python-urllib3", "aiohttp", "curl", "Wget", "Go-http-client", "okhttp", "axios", "Bun", "Deno"];

    private static string? Os(string s)
    {
        if (s.Contains("Windows", StringComparison.OrdinalIgnoreCase) || s.Contains("win32", StringComparison.Ordinal)) return "Windows";
        if (s.Contains("Android", StringComparison.Ordinal)) return "Android";
        if (s.Contains("iPhone", StringComparison.Ordinal) || s.Contains("iPad", StringComparison.Ordinal)) return "iOS";
        if (s.Contains("CrOS", StringComparison.Ordinal)) return "ChromeOS";
        if (s.Contains("Mac OS X", StringComparison.Ordinal) || s.Contains("Macintosh", StringComparison.Ordinal)
            || s.Contains("darwin", StringComparison.OrdinalIgnoreCase) || s.Contains("macOS", StringComparison.Ordinal)) return "macOS";
        if (s.Contains("Linux", StringComparison.OrdinalIgnoreCase)) return "Linux";
        return null;
    }

    private static string? Product(string s, string name)
    {
        var m = ProductRegex().Matches(s).FirstOrDefault(x => x.Groups[1].Value == name);
        return m is null ? null : MajorMinor(m.Groups[2].Value);
    }

    private static string MajorMinor(string v) => string.Join('.', v.Split('.').Take(2));
    private static string Major(string v) => v.Split('.')[0];
    private static string Named(string name, string? version) => string.IsNullOrEmpty(version) ? name : $"{name} {version}";

    [GeneratedRegex(@"(?<![\w.-])([A-Za-z][\w.-]*)/(\d+(?:\.\d+)*)")]
    private static partial Regex ProductRegex();
}
