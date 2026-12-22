using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using System.Text.Json.Serialization;

namespace OfficeHub.Modules.Sales.Domain;

public sealed class InboundWebhook
{
    public Guid Id { get; set; } = Guid.CreateVersion7();
    public required string Name { get; set; }
    public Guid OwnerEmployeeId { get; set; }
    public Guid CreatedByEmployeeId { get; set; }
    public string CreatedByName { get; set; } = "";
    public AcquisitionChannel Channel { get; set; }
    public string? Platform { get; set; }
    public string? Source { get; set; }
    public string? Campaign { get; set; }
    public required string SecretHash { get; set; }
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
    Created = 0,
    Duplicate = 1,
    Replayed = 2,
    Invalid = 3,
    Unauthorized = 4,
    Paused = 5,
    Failed = 6,
}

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
    public string? Payload { get; set; }
}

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

    public static string NewSecret() =>
        SecretPrefix + Convert.ToBase64String(RandomNumberGenerator.GetBytes(32)).TrimEnd('=').Replace('+', '-').Replace('/', '_');

    public static string Hash(string secret) => Convert.ToHexStringLower(SHA256.HashData(Encoding.UTF8.GetBytes(secret)));

    public static string Hint(string secret) => secret[^4..];

    public static bool LooksLikeSecret(string? s) =>
        s is { Length: 47 } && s.StartsWith(SecretPrefix, StringComparison.Ordinal) && s[4..].All(c => char.IsAsciiLetterOrDigit(c) || c is '-' or '_');

    public static bool Matches(string? secret, string hash) =>
        LooksLikeSecret(secret) && CryptographicOperations.FixedTimeEquals(Encoding.ASCII.GetBytes(Hash(secret!)), Encoding.ASCII.GetBytes(hash));

    public static (InboundLead? Lead, string? Error) Parse(string body)
    {
        if (string.IsNullOrWhiteSpace(body)) return (null, "Body rỗng — gửi JSON dạng { \"name\": …, \"phone\": … }");
        try
        {
            return JsonSerializer.Deserialize<InboundLead>(body, Json) is { } l ? (l, null) : (null, "Body phải là một đối tượng JSON");
        }
        catch (JsonException ex) { return (null, $"JSON không hợp lệ: {ex.Message}"); }
    }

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

    public static string? NameOf(InboundLead l) =>
        new[] { l.Name, l.Email, l.Phone }.Select(s => s?.Trim()).FirstOrDefault(s => !string.IsNullOrEmpty(s));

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
