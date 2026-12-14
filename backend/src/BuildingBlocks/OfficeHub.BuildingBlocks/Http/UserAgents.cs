using System.Text.RegularExpressions;

namespace OfficeHub.BuildingBlocks.Http;

/// <summary>
/// User-Agent dùng chung (TEST-290): làm sạch để lưu tra soát, bóc phần bọc của OfficeHub.Mcp, đổi thành nhãn thiết bị ngắn.
/// OAuth / HTTP không gửi tên máy — "thiết bị" chỉ suy ra từ UA (ứng dụng / trình duyệt + hệ điều hành) cộng với IP.
/// </summary>
public static partial class UserAgents
{
    /// <summary>Độ dài tối đa khi lưu (cột UserAgent).</summary>
    public const int MaxLength = 300;
    /// <summary>Độ dài tối đa của nhãn khi UA không nhận ra (lấy đoạn đầu).</summary>
    public const int MaxLabel = 40;
    /// <summary>OfficeHub.Mcp gọi Api với UA <c>OfficeHub.Mcp (&lt;UA gốc của client AI&gt;)</c> (OfficeHubApi.cs).</summary>
    public const string McpPrefix = "OfficeHub.Mcp (";
    /// <summary>UA của lệnh Mcp tự gọi (báo hiện diện bot…), không phải của client AI → không ghi đè thiết bị lần dùng cuối của grant.</summary>
    public const string McpInternal = "OfficeHub.Mcp/internal";

    /// <summary>Lệnh nội bộ của Mcp (<see cref="McpInternal"/>), không mang UA của client.</summary>
    public static bool IsMcpInternal(string? ua) => ua?.Trim().StartsWith("OfficeHub.Mcp/", StringComparison.Ordinal) == true;

    /// <summary>Bỏ ký tự điều khiển, cắt ≤ <see cref="MaxLength"/>; rỗng → null.</summary>
    public static string? Clean(string? ua)
    {
        if (string.IsNullOrWhiteSpace(ua)) return null;
        var s = new string(ua.Where(c => !char.IsControl(c)).ToArray()).Trim();
        if (s.Length == 0) return null;
        return s.Length > MaxLength ? s[..MaxLength] : s;
    }

    /// <summary>UA gốc của client: bóc <c>OfficeHub.Mcp (…)</c> nếu có, rồi làm sạch như <see cref="Clean"/>.</summary>
    public static string? Original(string? ua)
    {
        var s = ua?.Trim();
        if (s is not null && s.StartsWith(McpPrefix, StringComparison.Ordinal) && s.EndsWith(')'))
            s = s[McpPrefix.Length..^1];
        return Clean(s);
    }

    /// <summary>
    /// Nhãn thiết bị ngắn, vd "Claude Code 2.1 · macOS", "Chrome 142 · Windows", "Node.js", "python-httpx".
    /// UA không nhận ra → đoạn đầu của UA (≤ <see cref="MaxLabel"/> ký tự); rỗng → null.
    /// </summary>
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

    /// <summary>Thư viện HTTP hay gặp — nhãn chỉ giữ tên (không phiên bản).</summary>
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

    /// <summary>Phiên bản sau <c>name/</c> (đúng tên sản phẩm, không khớp giữa chừng tên khác), rút còn major.minor.</summary>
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
