using System.Net;
using System.Net.Sockets;
using System.Security.Cryptography;
using System.Text;

namespace OfficeHub.Modules.Notification.Domain;

public sealed class Webhook
{
    public Guid UserId { get; set; }
    public string Url { get; set; } = "";
    public string SecretEncrypted { get; set; } = "";
    public bool Enabled { get; set; } = true;
    public DateTimeOffset CreatedAt { get; set; }
    public DateTimeOffset UpdatedAt { get; set; }
    public DateTimeOffset? LastSuccessAt { get; set; }
    public DateTimeOffset? LastFailureAt { get; set; }
    public string? LastError { get; set; }
    public int ConsecutiveFailures { get; set; }
}

[System.Text.Json.Serialization.JsonConverter(typeof(System.Text.Json.Serialization.JsonStringEnumConverter<WebhookStatus>))]
public enum WebhookStatus { Pending, Sent, Failed }

public sealed class WebhookDelivery
{
    public Guid Id { get; set; } = Guid.CreateVersion7();
    public Guid UserId { get; set; }
    public string Event { get; set; } = "";
    public string DataJson { get; set; } = "{}";
    public DateTimeOffset CreatedAt { get; set; }
    public WebhookStatus Status { get; set; } = WebhookStatus.Pending;
    public int Attempts { get; set; }
    public DateTimeOffset? NextAttemptAt { get; set; }
    public DateTimeOffset? SentAt { get; set; }
    public int? ResponseStatus { get; set; }
    public string? Error { get; set; }
}

public static class WebhookRules
{
    public const int MaxUrlLength = 500;
    public const int MaxAttempts = 5;
    public const int DisableAfterFailures = 20;
    public static readonly TimeSpan Timeout = TimeSpan.FromSeconds(10);
    public static readonly TimeSpan KeepDeliveries = TimeSpan.FromDays(7);
    public const string SignatureHeader = "X-OfficeHub-Signature";
    public const string TimestampHeader = "X-OfficeHub-Timestamp";
    public const string EventHeader = "X-OfficeHub-Event";
    public const string DeliveryHeader = "X-OfficeHub-Delivery";

    public static string? UrlError(string? url, bool allowPrivate)
    {
        if (string.IsNullOrWhiteSpace(url)) return "Nhập URL webhook";
        url = url.Trim();
        if (url.Length > MaxUrlLength) return $"URL dài quá {MaxUrlLength} ký tự";
        if (!Uri.TryCreate(url, UriKind.Absolute, out var u)) return "URL không hợp lệ";
        if (u.Scheme != Uri.UriSchemeHttps && !(allowPrivate && u.Scheme == Uri.UriSchemeHttp)) return "URL webhook phải bắt đầu bằng https://";
        if (!string.IsNullOrEmpty(u.UserInfo)) return "URL không được chứa tên đăng nhập / mật khẩu";
        if (!string.IsNullOrEmpty(u.Fragment)) return "URL không được có phần #";
        if (!allowPrivate && (u.IsLoopback || (IPAddress.TryParse(u.Host.Trim('[', ']'), out var ip) && !IsPublic(ip)) || u.Host.EndsWith(".local", StringComparison.OrdinalIgnoreCase)
                              || u.Host.Equals("localhost", StringComparison.OrdinalIgnoreCase)))
            return "Không gửi webhook tới địa chỉ nội bộ";
        return null;
    }

    public static bool IsPublic(IPAddress ip)
    {
        if (ip.IsIPv4MappedToIPv6) ip = ip.MapToIPv4();
        if (IPAddress.IsLoopback(ip) || ip.Equals(IPAddress.Any) || ip.Equals(IPAddress.IPv6Any) || ip.Equals(IPAddress.Broadcast)) return false;
        if (ip.AddressFamily == AddressFamily.InterNetwork)
        {
            var b = ip.GetAddressBytes();
            return !(b[0] == 10 || b[0] == 0 || b[0] == 127
                     || (b[0] == 172 && b[1] >= 16 && b[1] <= 31)
                     || (b[0] == 192 && b[1] == 168)
                     || (b[0] == 169 && b[1] == 254)
                     || (b[0] == 100 && b[1] >= 64 && b[1] <= 127)
                     || b[0] >= 224);
        }
        if (ip.AddressFamily == AddressFamily.InterNetworkV6)
        {
            if (EmbeddedIPv4(ip) is { } v4) return IsPublic(v4);
            var b = ip.GetAddressBytes();
            if (b[0] == 0x20 && b[1] == 0x01 && b[2] == 0 && b[3] == 0) return false;
            return !(ip.IsIPv6LinkLocal || ip.IsIPv6SiteLocal || ip.IsIPv6Multicast || ip.IsIPv6UniqueLocal);
        }
        return false;
    }

    internal static IPAddress? EmbeddedIPv4(IPAddress ip)
    {
        var b = ip.GetAddressBytes();
        if (b.Length != 16) return null;
        if (b[0] == 0x00 && b[1] == 0x64 && b[2] == 0xff && b[3] == 0x9b) return new IPAddress(b[12..16]);
        if (b[0] == 0x20 && b[1] == 0x02) return new IPAddress(b[2..6]);
        if (b[..12].All(x => x == 0) && !(b[12] == 0 && b[13] == 0 && b[14] == 0 && b[15] <= 1)) return new IPAddress(b[12..16]);
        return null;
    }

    public static string NewSecret() => "whsec_" + Convert.ToBase64String(RandomNumberGenerator.GetBytes(32)).TrimEnd('=').Replace('+', '-').Replace('/', '_');

    public static string Sign(string secret, long timestamp, string body) =>
        "sha256=" + Convert.ToHexStringLower(HMACSHA256.HashData(Encoding.UTF8.GetBytes(secret), Encoding.UTF8.GetBytes($"{timestamp}.{body}")));

    public static DateTimeOffset? NextAttempt(int attempts, DateTimeOffset now) => attempts switch
    {
        1 => now.AddMinutes(1),
        2 => now.AddMinutes(5),
        3 => now.AddMinutes(15),
        4 => now.AddMinutes(60),
        _ => null,
    };

    public static bool Retryable(int? status) => status is null or 408 or 429 or >= 500;
}
