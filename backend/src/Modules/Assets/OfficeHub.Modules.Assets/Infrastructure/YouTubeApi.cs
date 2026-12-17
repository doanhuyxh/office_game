using System.Globalization;
using System.Text.Json;
using Microsoft.Extensions.Options;
using OfficeHub.BuildingBlocks.Configuration;
using OfficeHub.Modules.Assets.Contracts;
using OfficeHub.Modules.Assets.Domain;

namespace OfficeHub.Modules.Assets.Infrastructure;

/// <summary>
/// Cấu hình YouTube Data API v3 (TEST-297). Khoá KHÔNG ở đây: đọc qua <see cref="RuntimeConfig.YouTubeApiKey"/> mỗi lần gọi (TEST-298: lưu trên
/// Hệ thống → Cấu hình → YouTube trước, chưa lưu → <c>YouTube__ApiKey</c> trong .env; trống cả hai → Api vẫn chạy: thêm kênh bằng ID <c>UC…</c>,
/// bàn giao được, không đồng bộ). <c>YouTube__ApiUrl</c> / <c>YouTube__SyncInterval</c> chỉ đổi khi test (script e2e trỏ sang máy chủ giả).
/// </summary>
public sealed class YouTubeSettings
{
    public const string Section = "YouTube";
    public string ApiUrl { get; set; } = "https://www.googleapis.com/youtube/v3";
    /// <summary>Chỉ dùng khi test: rút chu kỳ job đồng bộ (mặc định 6 giờ, lần đầu 4 phút sau khởi động), vd <c>00:00:10</c>.</summary>
    public TimeSpan? SyncInterval { get; set; }
    /// <summary>Chỉ dùng khi test (TEST-299): trỏ các lời gọi dò quyền hạn của khoá sang máy chủ giả — <c>{ProbeUrl}/{mã API}/{đường dẫn}</c>.
    /// Trống = host Google cố định trong <see cref="Domain.YouTubeKeyScopeRules.Probes"/>.</summary>
    public string? ProbeUrl { get; set; }
}

/// <summary>Lỗi YouTube Data API (đã đổi sang câu tiếng Việt, không chứa khoá).</summary>
internal sealed class YouTubeApiException(string message) : Exception(message);

internal sealed record YtChannel(string Id, string? Title, string? Handle, string? Description, string? ThumbnailUrl, DateTimeOffset? PublishedAt,
    long? SubscriberCount, long? ViewCount, long? VideoCount, string? UploadsPlaylistId, string? BannerUrl = null);

internal sealed record YtVideo(string Id, string Title, string? Description, string? ThumbnailUrl, DateTimeOffset PublishedAt, int? DurationSeconds,
    long? ViewCount, long? LikeCount, long? CommentCount, List<string> Tags);

/// <summary>Một trang <c>playlistItems.list</c>: ID video + token trang kế (null = hết).</summary>
internal sealed record YtPlaylistPage(List<string> VideoIds, string? NextPageToken);

/// <summary>Các lời gọi YouTube Data API v3 cần cho kênh (chỉ đọc dữ liệu công khai, không OAuth, không <c>search.list</c>).</summary>
internal interface IYouTubeApi
{
    bool HasKey { get; }

    /// <summary><c>channels.list</c> theo ID / handle / tên người dùng cũ; null = không có kênh.</summary>
    Task<YtChannel?> ChannelAsync(YouTubeChannelRef r, CancellationToken ct);

    /// <summary><c>playlistItems.list</c> (playlist uploads, <see cref="YouTubeRules.PageSize"/> mỗi trang).</summary>
    Task<YtPlaylistPage> PlaylistPageAsync(string playlistId, string? pageToken, CancellationToken ct);

    /// <summary><c>videos.list</c> (tối đa <see cref="YouTubeRules.PageSize"/> ID mỗi lần). Video riêng tư / đã xoá không có trong kết quả.</summary>
    Task<List<YtVideo>> VideosAsync(IReadOnlyList<string> ids, CancellationToken ct);
}

internal sealed class YouTubeApi(IHttpClientFactory factory, IOptions<YouTubeSettings> options, RuntimeConfig runtime, YouTubeKeyScopeProbe scopeProbe) : IYouTubeApi, IYouTubeKeyCheck
{
    public const string HttpClientName = "youtube-data";

    /// <summary>Kênh cố định dùng cho nút "Kiểm tra" (kênh Google for Developers) — chỉ cần YouTube trả 200, có hay không có kênh đều là khoá đúng.</summary>
    internal const string CheckChannelId = "UC_x5XG1OV2P6uZZ5FSM9Ttw";

    public bool HasKey => runtime.YouTubeApiKey is not null;

    /// <summary>Nút "Kiểm tra" (TEST-298): một lần <c>channels.list?part=id</c> (1 đơn vị quota, không <c>search.list</c>). Đạt → dò quyền hạn của
    /// khoá (TEST-299, <see cref="YouTubeKeyScopeProbe"/>) bằng CÙNG khoá đó; không đạt → không dò tiếp.</summary>
    public async Task<YouTubeKeyCheckResult> CheckAsync(CancellationToken ct = default)
    {
        if (runtime.YouTubeApiKey is not { } key) return new(false, YouTubeRules.NoApiKeyError + " — nhập khoá rồi lưu trước khi kiểm tra");
        try
        {
            using var _ = await GetAsync($"channels?part=id&id={CheckChannelId}", ct, key);
        }
        catch (YouTubeApiException ex) { return new(false, ex.Message); }
        var scope = await scopeProbe.ProbeAsync(key, ct);
        return new(true, $"Khoá YouTube hoạt động ({(runtime.Stored(SettingsGroups.YouTube) is null ? "đọc từ .env" : "lưu trên trang")}): YouTube Data API v3 trả kết quả", scope);
    }

    public async Task<YtChannel?> ChannelAsync(YouTubeChannelRef r, CancellationToken ct)
    {
        var by = r.Kind switch
        {
            YouTubeRefKind.ChannelId => "id",
            YouTubeRefKind.Handle => "forHandle",
            _ => "forUsername",
        };
        using var doc = await GetAsync($"channels?part=snippet,statistics,contentDetails,brandingSettings&{by}={Uri.EscapeDataString(r.Value)}", ct);
        if (!doc.RootElement.TryGetProperty("items", out var items) || items.GetArrayLength() == 0) return null;
        var c = items[0];
        var sn = c.TryGetProperty("snippet", out var s) ? s : default;
        var st = c.TryGetProperty("statistics", out var t) ? t : default;
        var hidden = st.ValueKind == JsonValueKind.Object && st.TryGetProperty("hiddenSubscriberCount", out var h) && h.ValueKind == JsonValueKind.True;
        string? uploads = null;
        if (c.TryGetProperty("contentDetails", out var cd) && cd.TryGetProperty("relatedPlaylists", out var rp)) uploads = Str(rp, "uploads");
        // Ảnh bìa (TEST-301) — cùng lệnh channels.list nên không tốn thêm quota
        string? banner = null;
        if (c.TryGetProperty("brandingSettings", out var bs) && bs.TryGetProperty("image", out var img)) banner = Str(img, "bannerExternalUrl");
        return new(Str(c, "id") ?? r.Value, Str(sn, "title"), Str(sn, "customUrl") is { } cu ? (cu.StartsWith('@') ? cu : "@" + cu) : null,
            Str(sn, "description"), Thumb(sn), Date(sn, "publishedAt"), hidden ? null : Long(st, "subscriberCount"), Long(st, "viewCount"),
            Long(st, "videoCount"), uploads, YouTubeRules.IsHttpsUrl(banner) ? banner : null);
    }

    public async Task<YtPlaylistPage> PlaylistPageAsync(string playlistId, string? pageToken, CancellationToken ct)
    {
        var path = $"playlistItems?part=contentDetails&maxResults={YouTubeRules.PageSize}&playlistId={Uri.EscapeDataString(playlistId)}"
            + (pageToken is null ? "" : $"&pageToken={Uri.EscapeDataString(pageToken)}");
        using var doc = await GetAsync(path, ct);
        var ids = new List<string>();
        if (doc.RootElement.TryGetProperty("items", out var items))
            foreach (var it in items.EnumerateArray())
                if (it.TryGetProperty("contentDetails", out var cd) && Str(cd, "videoId") is { } id) ids.Add(id);
        return new(ids, Str(doc.RootElement, "nextPageToken"));
    }

    public async Task<List<YtVideo>> VideosAsync(IReadOnlyList<string> ids, CancellationToken ct)
    {
        if (ids.Count == 0) return [];
        using var doc = await GetAsync($"videos?part=snippet,contentDetails,statistics&maxResults={YouTubeRules.PageSize}&id={Uri.EscapeDataString(string.Join(',', ids))}", ct);
        var list = new List<YtVideo>();
        if (!doc.RootElement.TryGetProperty("items", out var items)) return list;
        foreach (var v in items.EnumerateArray())
        {
            var sn = v.TryGetProperty("snippet", out var s) ? s : default;
            var st = v.TryGetProperty("statistics", out var t) ? t : default;
            var cd = v.TryGetProperty("contentDetails", out var c) ? c : default;
            if (Str(v, "id") is not { } id) continue;
            var tags = sn.ValueKind == JsonValueKind.Object && sn.TryGetProperty("tags", out var tg) && tg.ValueKind == JsonValueKind.Array
                ? tg.EnumerateArray().Select(x => x.GetString()).OfType<string>().ToList() : [];
            list.Add(new(id, Str(sn, "title") ?? "(không có tiêu đề)", Str(sn, "description"), Thumb(sn),
                Date(sn, "publishedAt") ?? DateTimeOffset.UnixEpoch, YouTubeRules.ParseDuration(Str(cd, "duration")), Long(st, "viewCount"),
                Long(st, "likeCount"), Long(st, "commentCount"), tags));
        }
        return list;
    }

    /// <summary>GET có khoá ở header <c>X-Goog-Api-Key</c> (không đặt trong URL → không lọt vào log HTTP). Lỗi → <see cref="YouTubeApiException"/>.</summary>
    private async Task<JsonDocument> GetAsync(string path, CancellationToken ct, string? useKey = null)
    {
        var key = useKey ?? runtime.YouTubeApiKey ?? throw new YouTubeApiException(YouTubeRules.NoApiKeyError);
        using var req = new HttpRequestMessage(HttpMethod.Get, $"{options.Value.ApiUrl.TrimEnd('/')}/{path}");
        req.Headers.Add("X-Goog-Api-Key", key);
        HttpResponseMessage res;
        try { res = await factory.CreateClient(HttpClientName).SendAsync(req, ct); }
        catch (Exception ex) when (ex is HttpRequestException or TaskCanceledException && !ct.IsCancellationRequested)
        {
            throw new YouTubeApiException("Không kết nối được YouTube (mạng hoặc hết thời gian chờ)");
        }
        using (res)
        {
            var body = await res.Content.ReadAsStringAsync(ct);
            if (res.IsSuccessStatusCode)
            {
                try { return JsonDocument.Parse(body); }
                catch (JsonException) { throw new YouTubeApiException("YouTube trả dữ liệu không đọc được"); }
            }
            string? reason = null;
            try
            {
                using var err = JsonDocument.Parse(body);
                if (err.RootElement.TryGetProperty("error", out var e) && e.TryGetProperty("errors", out var es) && es.ValueKind == JsonValueKind.Array
                    && es.GetArrayLength() > 0) reason = Str(es[0], "reason");
            }
            catch (JsonException) { }
            throw new YouTubeApiException(YouTubeRules.DescribeError((int)res.StatusCode, reason));
        }
    }

    private static string? Str(JsonElement e, string name) =>
        e.ValueKind == JsonValueKind.Object && e.TryGetProperty(name, out var v) && v.ValueKind == JsonValueKind.String ? v.GetString() : null;

    /// <summary>Số đếm YouTube trả dạng chuỗi ("12400"); thiếu (bị ẩn / tắt) → null.</summary>
    private static long? Long(JsonElement e, string name) =>
        Str(e, name) is { } s && long.TryParse(s, NumberStyles.None, CultureInfo.InvariantCulture, out var n) ? n : null;

    private static DateTimeOffset? Date(JsonElement e, string name) =>
        Str(e, name) is { } s && DateTimeOffset.TryParse(s, CultureInfo.InvariantCulture, DateTimeStyles.AssumeUniversal, out var d) ? d.ToUniversalTime() : null;

    /// <summary>Ảnh lớn nhất có sẵn (high → medium → default).</summary>
    private static string? Thumb(JsonElement sn)
    {
        if (sn.ValueKind != JsonValueKind.Object || !sn.TryGetProperty("thumbnails", out var th)) return null;
        foreach (var k in new[] { "high", "medium", "default" })
            if (th.TryGetProperty(k, out var t) && Str(t, "url") is { } u) return u;
        return null;
    }
}
