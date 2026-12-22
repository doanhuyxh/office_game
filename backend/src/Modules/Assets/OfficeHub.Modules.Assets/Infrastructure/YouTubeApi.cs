using System.Globalization;
using System.Text.Json;
using Microsoft.Extensions.Options;
using OfficeHub.BuildingBlocks.Configuration;
using OfficeHub.Modules.Assets.Contracts;
using OfficeHub.Modules.Assets.Domain;

namespace OfficeHub.Modules.Assets.Infrastructure;

public sealed class YouTubeSettings
{
    public const string Section = "YouTube";
    public string ApiUrl { get; set; } = "https://www.googleapis.com/youtube/v3";
    public TimeSpan? SyncInterval { get; set; }
    public string? ProbeUrl { get; set; }
}

internal sealed class YouTubeApiException(string message) : Exception(message);

internal sealed record YtChannel(string Id, string? Title, string? Handle, string? Description, string? ThumbnailUrl, DateTimeOffset? PublishedAt,
    long? SubscriberCount, long? ViewCount, long? VideoCount, string? UploadsPlaylistId, string? BannerUrl = null);

internal sealed record YtVideo(string Id, string Title, string? Description, string? ThumbnailUrl, DateTimeOffset PublishedAt, int? DurationSeconds,
    long? ViewCount, long? LikeCount, long? CommentCount, List<string> Tags);

internal sealed record YtPlaylistPage(List<string> VideoIds, string? NextPageToken);

internal interface IYouTubeApi
{
    bool HasKey { get; }

    Task<YtChannel?> ChannelAsync(YouTubeChannelRef r, CancellationToken ct);

    Task<YtPlaylistPage> PlaylistPageAsync(string playlistId, string? pageToken, CancellationToken ct);

    Task<List<YtVideo>> VideosAsync(IReadOnlyList<string> ids, CancellationToken ct);
}

internal sealed class YouTubeApi(IHttpClientFactory factory, IOptions<YouTubeSettings> options, RuntimeConfig runtime, YouTubeKeyScopeProbe scopeProbe) : IYouTubeApi, IYouTubeKeyCheck
{
    public const string HttpClientName = "youtube-data";

    internal const string CheckChannelId = "UC_x5XG1OV2P6uZZ5FSM9Ttw";

    public bool HasKey => runtime.YouTubeApiKey is not null;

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

    private static long? Long(JsonElement e, string name) =>
        Str(e, name) is { } s && long.TryParse(s, NumberStyles.None, CultureInfo.InvariantCulture, out var n) ? n : null;

    private static DateTimeOffset? Date(JsonElement e, string name) =>
        Str(e, name) is { } s && DateTimeOffset.TryParse(s, CultureInfo.InvariantCulture, DateTimeStyles.AssumeUniversal, out var d) ? d.ToUniversalTime() : null;

    private static string? Thumb(JsonElement sn)
    {
        if (sn.ValueKind != JsonValueKind.Object || !sn.TryGetProperty("thumbnails", out var th)) return null;
        foreach (var k in new[] { "high", "medium", "default" })
            if (th.TryGetProperty(k, out var t) && Str(t, "url") is { } u) return u;
        return null;
    }
}
