using System.Text.Json;
using OfficeHub.Modules.Assets.Contracts;

namespace OfficeHub.Modules.Assets.Domain;

public sealed record YouTubeKeyProbeDef(string Id, string Name, string Url, string Call, IReadOnlyDictionary<string, string> Headers)
{
    public string PathAndQuery => new Uri(Url).PathAndQuery.TrimStart('/');
}

public static class YouTubeKeyScopeRules
{
    public static readonly TimeSpan ProbeTimeout = TimeSpan.FromSeconds(6);

    public const string YouTubeId = "youtube";
    public const string ConsoleUrl = "https://console.cloud.google.com/apis/credentials";

    public static readonly IReadOnlyList<YouTubeKeyProbeDef> Probes =
    [
        new("gemini", "Gemini API (Generative Language)", "https://generativelanguage.googleapis.com/v1beta/models?pageSize=1", "models.list",
            new Dictionary<string, string>()),
        new("translate", "Cloud Translation API", "https://translation.googleapis.com/language/translate/v2/languages", "languages (v2)",
            new Dictionary<string, string>()),
        new("places", "Places API (New)", "https://places.googleapis.com/v1/places/ChIJN1t_tDeuEmsRUsoyG83frY4", "places.get (field mask id)",
            new Dictionary<string, string> { ["X-Goog-FieldMask"] = "id" }),
    ];

    public static YouTubeKeyProbeStatus Classify(int? status, string? body)
    {
        if (status is null) return YouTubeKeyProbeStatus.Unknown;
        if (status is >= 200 and < 300) return YouTubeKeyProbeStatus.Allowed;
        return ErrorReason(body) switch
        {
            "API_KEY_SERVICE_BLOCKED" => YouTubeKeyProbeStatus.KeyBlocked,
            "SERVICE_DISABLED" => YouTubeKeyProbeStatus.ServiceDisabled,
            "API_KEY_IP_ADDRESS_BLOCKED" => YouTubeKeyProbeStatus.IpBlocked,
            "API_KEY_HTTP_REFERRER_BLOCKED" => YouTubeKeyProbeStatus.RefererBlocked,
            "API_KEY_ANDROID_APP_BLOCKED" or "API_KEY_IOS_APP_BLOCKED" => YouTubeKeyProbeStatus.AppBlocked,
            _ => YouTubeKeyProbeStatus.Unknown,
        };
    }

    public static string? ErrorReason(string? body)
    {
        if (string.IsNullOrWhiteSpace(body)) return null;
        try
        {
            using var doc = JsonDocument.Parse(body);
            if (doc.RootElement.ValueKind != JsonValueKind.Object || !doc.RootElement.TryGetProperty("error", out var e) || e.ValueKind != JsonValueKind.Object
                || !e.TryGetProperty("details", out var ds) || ds.ValueKind != JsonValueKind.Array) return null;
            foreach (var d in ds.EnumerateArray())
            {
                if (d.ValueKind != JsonValueKind.Object) continue;
                var type = d.TryGetProperty("@type", out var t) && t.ValueKind == JsonValueKind.String ? t.GetString() : null;
                if (type?.EndsWith("google.rpc.ErrorInfo", StringComparison.Ordinal) != true) continue;
                if (d.TryGetProperty("reason", out var r) && r.ValueKind == JsonValueKind.String) return r.GetString();
            }
        }
        catch (JsonException) { }
        return null;
    }

    public static string Label(YouTubeKeyProbeStatus s) => s switch
    {
        YouTubeKeyProbeStatus.Allowed => "Gọi được",
        YouTubeKeyProbeStatus.KeyBlocked => "Bị chặn bởi giới hạn của khoá",
        YouTubeKeyProbeStatus.ServiceDisabled => "Project chưa bật API này",
        YouTubeKeyProbeStatus.IpBlocked => "Bị chặn: khoá giới hạn theo địa chỉ IP",
        YouTubeKeyProbeStatus.RefererBlocked => "Bị chặn: khoá giới hạn theo website (referrer)",
        YouTubeKeyProbeStatus.AppBlocked => "Bị chặn: khoá giới hạn theo ứng dụng Android / iOS",
        _ => "Không xác định được",
    };

    private static string? Note(YouTubeKeyProbeStatus s) => s switch
    {
        YouTubeKeyProbeStatus.ServiceDisabled => "Không phải khoá bị giới hạn: bật API này trên project thì khoá có thể gọi được",
        YouTubeKeyProbeStatus.Unknown => "Lỗi mạng, quá giờ, hết hạn mức hoặc lỗi lạ — không đoán",
        _ => null,
    };

    public static YouTubeKeyApiProbe Row(YouTubeKeyProbeDef def, YouTubeKeyProbeStatus s) => new(def.Id, def.Name, def.Call, s, Label(s), Note(s));

    public static YouTubeKeyApiProbe YouTubeRow() => new(YouTubeId, "YouTube Data API v3", "channels.list (bước Kiểm tra)", YouTubeKeyProbeStatus.Allowed,
        Label(YouTubeKeyProbeStatus.Allowed), "API khoá cần dùng");

    public static YouTubeKeyScope Assess(IReadOnlyList<YouTubeKeyApiProbe> apis)
    {
        var others = apis.Where(a => a.Api != YouTubeId).ToList();
        var extra = others.Where(a => a.Status == YouTubeKeyProbeStatus.Allowed).Select(a => a.Name).ToList();
        var notes = new List<string>();
        string verdict, summary;
        if (extra.Count > 0)
        {
            verdict = "warning";
            summary = $"Khoá gọi được cả API ngoài YouTube: {string.Join(", ", extra)}. Lộ khoá thì bị dùng cho các API này (có thể phát sinh phí) — "
                + "nên đặt API restrictions của khoá chỉ còn YouTube Data API v3";
        }
        else if (others.Count > 0 && others.All(a => a.Status == YouTubeKeyProbeStatus.KeyBlocked))
        {
            verdict = "ok";
            summary = "Không phát hiện quyền thừa trong các API đã thử";
        }
        else
        {
            verdict = "info";
            summary = "Không phát hiện API ngoài YouTube gọi được, nhưng chưa kết luận được khoá đã giới hạn API";
            var disabled = others.Where(a => a.Status == YouTubeKeyProbeStatus.ServiceDisabled).Select(a => a.Name).ToList();
            if (disabled.Count > 0)
                notes.Add($"{string.Join(", ", disabled)}: project chưa bật nên chưa biết khoá có bị chặn không — bật API sau này thì khoá có thể gọi được");
            var unknown = others.Where(a => a.Status == YouTubeKeyProbeStatus.Unknown).Select(a => a.Name).ToList();
            if (unknown.Count > 0) notes.Add($"{string.Join(", ", unknown)}: không xác định được (lỗi mạng / quá giờ / lỗi lạ)");
        }
        notes.Add("Giới hạn IP / website: không xác định được từ đây — máy chủ gọi được không chứng minh khoá không giới hạn IP. Tự xem ở Google Cloud Console → Credentials");
        return new(apis, verdict, summary, notes, ConsoleUrl);
    }
}
