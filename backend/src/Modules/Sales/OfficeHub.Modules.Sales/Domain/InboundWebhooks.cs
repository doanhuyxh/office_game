using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using System.Text.Json.Serialization;

namespace OfficeHub.Modules.Sales.Domain;

/// <summary>
/// Kết nối webhook nhận khách hàng từ hệ thống ngoài (Zapier, Make, form website, CRM khác…). Mỗi kết nối có URL riêng
/// (<c>POST /api/sales/public/webhooks/{id}</c>) + khoá bí mật (DB giữ hash, chỉ hiện một lần), giá trị nguồn mặc định và người phụ trách khách mới.
/// </summary>
public sealed class InboundWebhook
{
    public Guid Id { get; set; } = Guid.CreateVersion7();
    public required string Name { get; set; }
    /// <summary>Người phụ trách khách mới tạo qua webhook (nhận thông báo).</summary>
    public Guid OwnerEmployeeId { get; set; }
    public Guid CreatedByEmployeeId { get; set; }
    public string CreatedByName { get; set; } = "";
    /// <summary>Giá trị nguồn mặc định khi dữ liệu gửi lên bỏ trống.</summary>
    public AcquisitionChannel Channel { get; set; }
    public string? Platform { get; set; }
    public string? Source { get; set; }
    public string? Campaign { get; set; }
    public required string SecretHash { get; set; }
    /// <summary>4 ký tự cuối của khoá — để nhận ra khoá đang dùng.</summary>
    public required string SecretHint { get; set; }
    public bool IsActive { get; set; } = true;
    public DateTimeOffset CreatedAt { get; set; }
    public DateTimeOffset? LastCalledAt { get; set; }
    public int CreatedCount { get; set; }
    public int DuplicateCount { get; set; }
    public int FailedCount { get; set; }
}

[JsonConverter(typeof(JsonStringEnumConverter<InboundCallStatus>))]
public enum InboundCallStatus
{
    /// <summary>Tạo khách mới.</summary>
    Created = 0,
    /// <summary>SĐT / email đã có → ghi lượt quay lại cho khách có sẵn.</summary>
    Duplicate = 1,
    /// <summary>Gửi lại cùng <c>externalId</c> → bỏ qua, không tạo lần hai.</summary>
    Replayed = 2,
    /// <summary>Dữ liệu sai (JSON, thiếu tên / liên lạc, quá dài…).</summary>
    Invalid = 3,
    /// <summary>Thiếu / sai khoá.</summary>
    Unauthorized = 4,
    /// <summary>Webhook đang tạm dừng.</summary>
    Paused = 5,
    /// <summary>Lỗi cấu hình (người phụ trách đã nghỉ…).</summary>
    Failed = 6,
}

/// <summary>Nhật ký một lần gọi webhook (giữ <see cref="InboundWebhookRules.LogRetention"/>).</summary>
public sealed class InboundWebhookCall
{
    public Guid Id { get; set; } = Guid.CreateVersion7();
    public Guid WebhookId { get; set; }
    public DateTimeOffset At { get; set; }
    public InboundCallStatus Status { get; set; }
    public int HttpStatus { get; set; }
    public Guid? CustomerId { get; set; }
    public string? ExternalId { get; set; }
    public string? Ip { get; set; }
    public string? Message { get; set; }
    /// <summary>Body nhận được (cắt <see cref="InboundWebhookRules.MaxPayloadLog"/> ký tự) — để người cài đặt soát ánh xạ trường.</summary>
    public string? Payload { get; set; }
}

/// <summary>Dữ liệu một khách gửi tới webhook (JSON camelCase). Trường lạ ở cấp gốc → <see cref="Fields"/> → ghi vào ghi chú khách.</summary>
public sealed record InboundLead
{
    public string? ExternalId { get; init; }
    public string? Name { get; init; }
    public CustomerKind? Kind { get; init; }
    public string? Phone { get; init; }
    public string? Email { get; init; }
    public string? TaxCode { get; init; }
    public string? Address { get; init; }
    public string? Note { get; init; }
    public AttributionInput? Attribution { get; init; }
    [JsonExtensionData] public Dictionary<string, JsonElement>? Fields { get; init; }
}

public static class InboundWebhookRules
{
    public const string Header = "X-Webhook-Key";
    public const string CapturedBy = "webhook";
    public const string SecretPrefix = "whk_";
    public const int MaxBodyBytes = 32 * 1024;
    public const int RequestsPerMinute = 60;
    public const int MaxPerCreator = 20;
    public const int MaxPayloadLog = 4000;
    public const int MaxExtraFields = 30;
    public const int NoteMax = 2000;
    public static readonly TimeSpan LogRetention = TimeSpan.FromDays(30);

    public static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);

    /// <summary><c>whk_</c> + 43 ký tự base64url (32 byte ngẫu nhiên).</summary>
    public static string NewSecret() =>
        SecretPrefix + Convert.ToBase64String(RandomNumberGenerator.GetBytes(32)).TrimEnd('=').Replace('+', '-').Replace('/', '_');

    public static string Hash(string secret) => Convert.ToHexStringLower(SHA256.HashData(Encoding.UTF8.GetBytes(secret)));

    public static string Hint(string secret) => secret[^4..];

    public static bool LooksLikeSecret(string? s) =>
        s is { Length: 47 } && s.StartsWith(SecretPrefix, StringComparison.Ordinal) && s[4..].All(c => char.IsAsciiLetterOrDigit(c) || c is '-' or '_');

    /// <summary>So khoá gửi lên với hash đã lưu, thời gian cố định.</summary>
    public static bool Matches(string? secret, string hash) =>
        LooksLikeSecret(secret) && CryptographicOperations.FixedTimeEquals(Encoding.ASCII.GetBytes(Hash(secret!)), Encoding.ASCII.GetBytes(hash));

    /// <summary>Đọc JSON; lỗi → null + thông điệp tiếng Việt.</summary>
    public static (InboundLead? Lead, string? Error) Parse(string body)
    {
        if (string.IsNullOrWhiteSpace(body)) return (null, "Body rỗng — gửi JSON dạng { \"name\": …, \"phone\": … }");
        try
        {
            return JsonSerializer.Deserialize<InboundLead>(body, Json) is { } l ? (l, null) : (null, "Body phải là một đối tượng JSON");
        }
        catch (JsonException ex) { return (null, $"JSON không hợp lệ: {ex.Message}"); }
    }

    /// <summary>Ô nguồn bỏ trống lấy giá trị mặc định của webhook (kênh, nền tảng, nguồn, chiến dịch).</summary>
    public static AttributionInput WithDefaults(AttributionInput? i, InboundWebhook w)
    {
        i ??= new AttributionInput();
        return i with
        {
            Channel = i.Channel ?? w.Channel,
            Platform = string.IsNullOrWhiteSpace(i.Platform) ? w.Platform : i.Platform,
            Source = string.IsNullOrWhiteSpace(i.Source) ? w.Source : i.Source,
            Campaign = string.IsNullOrWhiteSpace(i.Campaign) ? w.Campaign : i.Campaign,
        };
    }

    /// <summary>Tên khách: <c>name</c>; trống thì lấy email / SĐT để vẫn nhận được khách.</summary>
    public static string? NameOf(InboundLead l) =>
        new[] { l.Name, l.Email, l.Phone }.Select(s => s?.Trim()).FirstOrDefault(s => !string.IsNullOrEmpty(s));

    /// <summary>Ghi chú = <c>note</c> + các trường lạ dạng "khoá: giá trị" (chỉ giá trị đơn, tối đa <see cref="MaxExtraFields"/>), cắt <see cref="NoteMax"/> ký tự.</summary>
    public static string? BuildNote(InboundLead l)
    {
        var lines = new List<string>();
        if (!string.IsNullOrWhiteSpace(l.Note)) lines.Add(l.Note.Trim());
        foreach (var (k, v) in (l.Fields ?? []).Take(MaxExtraFields))
        {
            var s = v.ValueKind switch
            {
                JsonValueKind.String => v.GetString(),
                JsonValueKind.Number or JsonValueKind.True or JsonValueKind.False => v.GetRawText(),
                _ => null,
            };
            if (!string.IsNullOrWhiteSpace(s) && !string.IsNullOrWhiteSpace(k)) lines.Add($"{k.Trim()}: {s.Trim()}");
        }
        if (lines.Count == 0) return null;
        var note = string.Join('\n', lines);
        return note.Length > NoteMax ? note[..NoteMax] : note;
    }

    public static string? Truncate(string? s, int max) => s is null ? null : s.Length > max ? s[..max] : s;

    public static int HttpStatusOf(InboundCallStatus s) => s switch
    {
        InboundCallStatus.Created => 201,
        InboundCallStatus.Duplicate or InboundCallStatus.Replayed => 200,
        InboundCallStatus.Invalid => 400,
        InboundCallStatus.Unauthorized => 401,
        _ => 409,
    };
}
