using System.Text;
using System.Text.Json;
using System.Text.Json.Serialization;
using System.Web;

namespace OfficeHub.Modules.Sales.Domain;

/// <summary>Kênh khách đến (TEST-321) — dùng để gom báo cáo; giá trị UTM do người nhập nên dễ lộn xộn, kênh là chỗ dựa ổn định.</summary>
[JsonConverter(typeof(JsonStringEnumConverter<AcquisitionChannel>))]
public enum AcquisitionChannel { Organic = 0, PaidAds = 1, Social = 2, Referral = 3, Event = 4, Outbound = 5, Other = 6 }

/// <summary>Mã nhấp quảng cáo (Google / Facebook / TikTok) — cần khi sau này đẩy chuyển đổi ngược về nền tảng.</summary>
public sealed record ClickIds(string? Gclid = null, string? Fbclid = null, string? Ttclid = null)
{
    [JsonIgnore] public bool IsEmpty => Gclid is null && Fbclid is null && Ttclid is null;
}

/// <summary>
/// Nguồn khách hàng lần đầu (first-touch) — bản ghi JSON lưu ở cột jsonb <c>customers.Attribution</c> (TEST-321). <see cref="V"/> = phiên bản cấu trúc;
/// thêm trường mới không cần migration; <see cref="Extra"/> để mở rộng (≤ 20 khoá). Nguồn / phương tiện / chiến dịch… = <c>utm_*</c>, lưu chữ thường.
/// </summary>
public sealed record CustomerAttribution
{
    public int V { get; init; } = AttributionRules.Version;
    public AcquisitionChannel Channel { get; init; }
    public string? Platform { get; init; }
    public string? Source { get; init; }
    public string? Medium { get; init; }
    public string? Campaign { get; init; }
    public string? CampaignId { get; init; }
    public string? AdGroup { get; init; }
    public string? Ad { get; init; }
    public string? Term { get; init; }
    public string? Content { get; init; }
    public string? LandingUrl { get; init; }
    public string? ReferrerUrl { get; init; }
    public string? ReferredBy { get; init; }
    public ClickIds? ClickIds { get; init; }
    public DateTimeOffset CapturedAt { get; init; }
    /// <summary><c>manual</c> = nhân viên nhập; sau này <c>website</c>, <c>facebook</c>… khi có kết nối tự động.</summary>
    public string CapturedBy { get; init; } = AttributionRules.Manual;
    public Dictionary<string, string>? Extra { get; init; }
}

/// <summary>Dữ liệu nguồn khách gửi lên khi tạo / sửa khách (chưa chuẩn hoá).</summary>
public sealed record AttributionInput(AcquisitionChannel? Channel = null, string? Platform = null, string? Source = null, string? Medium = null,
    string? Campaign = null, string? CampaignId = null, string? AdGroup = null, string? Ad = null, string? Term = null, string? Content = null,
    string? LandingUrl = null, string? ReferrerUrl = null, string? ReferredBy = null, string? Gclid = null, string? Fbclid = null, string? Ttclid = null,
    Dictionary<string, string>? Extra = null);

/// <summary>Quy tắc nguồn khách (TEST-321): chuẩn hoá, tách UTM từ link landing, kiểm hợp lệ, (de)serialize JSON.</summary>
public static class AttributionRules
{
    public const int Version = 1;
    public const string Manual = "manual";
    public const int MaxBytes = 8 * 1024;
    public const int MaxExtraKeys = 20;
    /// <summary>Nền tảng cho phép (chữ thường) — cố định để báo cáo gom đúng.</summary>
    public static readonly string[] Platforms = ["facebook", "google", "tiktok", "zalo", "youtube", "linkedin", "website", "other"];

    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web) { DefaultIgnoreCondition = JsonIgnoreCondition.WhenWritingNull };

    public static string Serialize(CustomerAttribution a) => JsonSerializer.Serialize(a, Json);

    public static CustomerAttribution? Deserialize(string? json)
    {
        if (string.IsNullOrWhiteSpace(json)) return null;
        try { return JsonSerializer.Deserialize<CustomerAttribution>(json, Json); }
        catch (JsonException) { return null; }
    }

    /// <summary>JSON con để lọc bằng <c>@&gt;</c> (jsonb contains): <c>{"channel":"PaidAds"}</c>.</summary>
    public static string ContainsJson(string property, string value) => JsonSerializer.Serialize(new Dictionary<string, string> { [property] = value }, Json);

    /// <summary>
    /// Dựng bản ghi từ dữ liệu gửi lên: bỏ khoảng trắng thừa, nguồn / phương tiện / chiến dịch / từ khoá / nội dung / nền tảng → chữ thường;
    /// ô UTM / mã nhấp còn trống thì lấy từ query của <c>landingUrl</c>. <c>capturedAt</c> giữ của bản cũ (thời điểm ghi nhận lần đầu).
    /// Chưa kiểm hợp lệ — gọi <see cref="Validate"/> trước.
    /// </summary>
    public static CustomerAttribution Build(AttributionInput i, CustomerAttribution? existing, DateTimeOffset now, string capturedBy = Manual)
    {
        var q = Query(i.LandingUrl);
        string? Q(string k) => Clean(q?.Get(k));
        var ids = new ClickIds(Clean(i.Gclid) ?? Q("gclid"), Clean(i.Fbclid) ?? Q("fbclid"), Clean(i.Ttclid) ?? Q("ttclid"));
        var extra = i.Extra?.Where(kv => !string.IsNullOrWhiteSpace(kv.Key))
            .ToDictionary(kv => kv.Key.Trim(), kv => kv.Value?.Trim() ?? "", StringComparer.Ordinal);
        return new CustomerAttribution
        {
            Channel = i.Channel ?? AcquisitionChannel.Other,
            Platform = Lower(i.Platform),
            Source = Lower(i.Source) ?? Lower(Q("utm_source")),
            Medium = Lower(i.Medium) ?? Lower(Q("utm_medium")),
            Campaign = Lower(i.Campaign) ?? Lower(Q("utm_campaign")),
            CampaignId = Clean(i.CampaignId) ?? Q("utm_id"),
            AdGroup = Clean(i.AdGroup),
            Ad = Clean(i.Ad),
            Term = Lower(i.Term) ?? Lower(Q("utm_term")),
            Content = Lower(i.Content) ?? Lower(Q("utm_content")),
            LandingUrl = Clean(i.LandingUrl),
            ReferrerUrl = Clean(i.ReferrerUrl),
            ReferredBy = Clean(i.ReferredBy),
            ClickIds = ids.IsEmpty ? null : ids,
            CapturedAt = existing?.CapturedAt ?? now,
            CapturedBy = existing?.CapturedBy ?? capturedBy,
            Extra = extra is { Count: > 0 } ? extra : null,
        };
    }

    /// <summary>Lỗi theo field (key <c>attribution.&lt;trường&gt;</c>); rỗng = hợp lệ. <paramref name="i"/> là dữ liệu gốc (kiểm kênh có chọn chưa).</summary>
    public static List<(string Field, string Message)> Validate(AttributionInput i, CustomerAttribution a)
    {
        var e = new List<(string, string)>();
        void Max(string? v, int max, string field, string label) { if (v is { } s && s.Length > max) e.Add(($"attribution.{field}", $"{label} tối đa {max} ký tự")); }
        if (i.Channel is null) e.Add(("attribution.channel", "Chọn kênh khách đến"));
        else if (!Enum.IsDefined(i.Channel.Value)) e.Add(("attribution.channel", "Kênh không hợp lệ"));
        if (a.Platform is { } p && !Platforms.Contains(p)) e.Add(("attribution.platform", "Nền tảng không hợp lệ"));
        Max(a.Source, 100, "source", "Nguồn");
        Max(a.Medium, 100, "medium", "Phương tiện");
        Max(a.Campaign, 200, "campaign", "Chiến dịch");
        Max(a.CampaignId, 100, "campaignId", "Mã chiến dịch");
        Max(a.AdGroup, 200, "adGroup", "Nhóm quảng cáo");
        Max(a.Ad, 200, "ad", "Quảng cáo");
        Max(a.Term, 200, "term", "Từ khoá");
        Max(a.Content, 200, "content", "Nội dung");
        Max(a.ReferredBy, 200, "referredBy", "Người giới thiệu");
        Max(a.ClickIds?.Gclid, 500, "gclid", "gclid");
        Max(a.ClickIds?.Fbclid, 500, "fbclid", "fbclid");
        Max(a.ClickIds?.Ttclid, 500, "ttclid", "ttclid");
        foreach (var (v, field, label) in new[] { (a.LandingUrl, "landingUrl", "Link landing"), (a.ReferrerUrl, "referrerUrl", "Link giới thiệu") })
        {
            if (v is null) continue;
            if (v.Length > 1000) e.Add(($"attribution.{field}", $"{label} tối đa 1000 ký tự"));
            else if (!IsHttpUrl(v)) e.Add(($"attribution.{field}", $"{label} phải là địa chỉ http(s) đầy đủ"));
        }
        if (a.Extra is { } x)
        {
            if (x.Count > MaxExtraKeys) e.Add(("attribution.extra", $"Thông tin thêm tối đa {MaxExtraKeys} khoá"));
            if (x.Any(kv => kv.Key.Length > 50 || kv.Value.Length > 500)) e.Add(("attribution.extra", "Khoá tối đa 50 ký tự, giá trị tối đa 500 ký tự"));
        }
        if (e.Count == 0 && Encoding.UTF8.GetByteCount(Serialize(a)) > MaxBytes) e.Add(("attribution", "Thông tin nguồn khách quá lớn (tối đa 8 KB)"));
        return e;
    }

    /// <summary>Nhãn tiếng Việt của kênh (thông báo).</summary>
    public static string ChannelLabel(AcquisitionChannel c) => c switch
    {
        AcquisitionChannel.Organic => "Website tự nhiên", AcquisitionChannel.PaidAds => "Quảng cáo trả phí", AcquisitionChannel.Social => "Mạng xã hội",
        AcquisitionChannel.Referral => "Giới thiệu", AcquisitionChannel.Event => "Sự kiện / hội chợ", AcquisitionChannel.Outbound => "Chủ động tìm",
        _ => "Khác",
    };

    /// <summary>Gộp cửa sổ lượt đến: cùng kênh + nguồn + chiến dịch trong khoảng này → tăng số lần của lượt gần nhất (TEST-322).</summary>
    public static readonly TimeSpan MergeWindow = TimeSpan.FromHours(24);

    /// <summary>Lượt mới có gộp vào lượt gần nhất không: trong <see cref="MergeWindow"/> kể từ lần gộp cuối và cùng kênh + nguồn + chiến dịch.</summary>
    public static bool SameTouch(DateTimeOffset lastAt, CustomerAttribution? last, CustomerAttribution next, DateTimeOffset now) =>
        last is not null && now - lastAt < MergeWindow && now >= lastAt
        && last.Channel == next.Channel && last.Source == next.Source && last.Campaign == next.Campaign;

    private static bool IsHttpUrl(string s) => Uri.TryCreate(s, UriKind.Absolute, out var u) && (u.Scheme == Uri.UriSchemeHttp || u.Scheme == Uri.UriSchemeHttps);

    private static System.Collections.Specialized.NameValueCollection? Query(string? url) =>
        url is { } s && Uri.TryCreate(s.Trim(), UriKind.Absolute, out var u) && u.Query.Length > 1 ? HttpUtility.ParseQueryString(u.Query) : null;

    private static string? Clean(string? s) => string.IsNullOrWhiteSpace(s) ? null : string.Join(' ', s.Split((char[]?)null, StringSplitOptions.RemoveEmptyEntries));
    private static string? Lower(string? s) => Clean(s)?.ToLowerInvariant();
}
