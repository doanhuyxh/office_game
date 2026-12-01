using System.Net.Http.Headers;
using System.Text.Json;
using Microsoft.Extensions.Options;
using OfficeHub.Modules.Assets.Domain;

namespace OfficeHub.Modules.Assets.Infrastructure;

/// <summary>
/// Cấu hình Graph API (tuỳ chọn, có mặc định — không cần thêm vào .env). <c>Facebook__GraphUrl</c> / <c>Facebook__VideoUrl</c> chỉ đổi khi test
/// (script e2e trỏ sang máy chủ giả).
/// </summary>
public sealed class FacebookSettings
{
    public const string Section = "Facebook";
    public string GraphUrl { get; set; } = "https://graph.facebook.com";
    public string VideoUrl { get; set; } = "https://graph-video.facebook.com";
    public string ApiVersion { get; set; } = "v23.0";
    /// <summary>Chỉ dùng khi test: rút chu kỳ job kiểm tra token (mặc định 5 giờ, lần đầu 3 phút sau khởi động), vd <c>00:00:06</c>.</summary>
    public TimeSpan? TokenCheckInterval { get; set; }
    /// <summary>Chỉ dùng khi test: rút chu kỳ job dọn ảnh / video không dùng (mặc định 1 ngày, lần đầu 5 phút sau khởi động) — TEST-209.</summary>
    public TimeSpan? MediaCleanupInterval { get; set; }
    /// <summary>Chỉ dùng khi test: timeout lệnh Graph thường (mặc định <see cref="SocialRules.GraphTimeout"/>) / lệnh đăng video
    /// (mặc định <see cref="SocialRules.VideoPublishTimeout"/>) — TEST-209.</summary>
    public TimeSpan? HttpTimeout { get; set; }
    public TimeSpan? VideoTimeout { get; set; }
}

internal sealed record GraphError(int? HttpStatus, int? Code, int? Subcode, string Message);

internal sealed class GraphException(GraphError error) : Exception(error.Message)
{
    public GraphError Error { get; } = error;
}

internal sealed record FbMe(string Id, string Name);
internal sealed record FbPage(string Id, string Name, string? Category, string? Link, string? PictureUrl, string? AccessToken);
internal sealed record FbPublished(string Id, string? Permalink);
internal sealed record FbMediaRef(SocialMediaKind Kind, string Url);
internal sealed record FbPagePost(string Id, string? Message, DateTimeOffset CreatedTime, string? Permalink, string? PictureUrl, string? StatusType,
    int Reactions, int Comments, int Shares, bool? IsHidden = null);
/// <summary>Bình luận / trả lời trên Facebook (TEST-212). <c>FromId</c> / <c>FromName</c> null khi Facebook không trả <c>from</c>.</summary>
internal sealed record FbComment(string Id, string? Message, string? FromId, string? FromName, string? FromPictureUrl, DateTimeOffset CreatedTime,
    int LikeCount, int CommentCount, string? AttachmentType, string? AttachmentImageUrl, string? AttachmentUrl);
/// <summary>Một trang bình luận + cursor <c>after</c> của trang kế (null = hết).</summary>
internal sealed record FbCommentPage(List<FbComment> Items, string? After);

/// <summary>Các lời gọi Graph API cần cho đăng bài lên Fanpage.</summary>
internal interface IFacebookGraph
{
    /// <summary>Kiểm tra token (System User): trả id + tên.</summary>
    Task<FbMe> MeAsync(string token, CancellationToken ct);

    /// <summary>Các trang System User được giao trong BM (kèm page token).</summary>
    Task<List<FbPage>> PagesAsync(string token, CancellationToken ct);

    /// <summary>Quyền của token (<c>GET /me/permissions</c>): tên + trạng thái granted / declined / expired.</summary>
    Task<List<SocialTokenPermission>> PermissionsAsync(string token, CancellationToken ct);

    /// <summary>
    /// Bài đã đăng của trang, mới nhất trước (<c>/{page}/published_posts</c>, page token) — tối đa <paramref name="limit"/> bài, kèm số cảm xúc /
    /// bình luận / chia sẻ (chỉ số đếm).
    /// </summary>
    Task<List<FbPagePost>> PagePostsAsync(string pageId, string pageToken, int limit, CancellationToken ct);

    /// <summary>Ẩn / hiện lại bài của trang trên dòng thời gian (<c>POST /{post-id}</c> với <c>is_hidden</c>, page token) — TEST-211.</summary>
    Task SetPostHiddenAsync(string postId, string pageToken, bool hidden, CancellationToken ct);

    /// <summary>Xoá vĩnh viễn bài của trang (<c>DELETE /{post-id}</c>, page token) — TEST-211.</summary>
    Task DeletePostAsync(string postId, string pageToken, CancellationToken ct);

    /// <summary>
    /// Bình luận của một bài (<paramref name="topLevel"/> = true: cấp 1, mới nhất trước) hoặc trả lời của một bình luận (cũ nhất trước) —
    /// <c>GET /{id}/comments</c>, page token, <paramref name="limit"/> mỗi lần, cursor <paramref name="after"/> — TEST-212.
    /// </summary>
    Task<FbCommentPage> CommentsAsync(string objectId, string pageToken, bool topLevel, string? after, int limit, CancellationToken ct);

    /// <summary>Trả lời một bình luận dưới tên Trang (<c>POST /{comment-id}/comments</c> với <c>message</c>) → id trả lời mới — TEST-212.</summary>
    Task<string> ReplyCommentAsync(string commentId, string pageToken, string message, CancellationToken ct);

    /// <summary>Đăng bài: chỉ chữ / link → /feed; 1 ảnh → /photos; nhiều ảnh → tải ẩn từng ảnh rồi /feed + attached_media; 1 video → /videos.</summary>
    Task<FbPublished> PublishAsync(string pageId, string pageToken, string message, string? link, IReadOnlyList<FbMediaRef> media, CancellationToken ct);
}

/// <summary>Gọi Graph API bằng HttpClient. Token đi qua header Authorization (không nằm trong URL → không lọt vào log HTTP).</summary>
internal sealed class FacebookGraph(IHttpClientFactory factory, IOptions<FacebookSettings> options) : IFacebookGraph
{
    public const string HttpClientName = "facebook-graph";
    /// <summary>Client riêng cho lệnh đăng video (timeout dài — Facebook tải tệp từ S3 rồi mới trả kết quả, TEST-209).</summary>
    public const string VideoHttpClientName = "facebook-graph-video";
    private readonly FacebookSettings _s = options.Value;

    private string Url(string path, bool video = false) => $"{(video ? _s.VideoUrl : _s.GraphUrl).TrimEnd('/')}/{_s.ApiVersion}/{path.TrimStart('/')}";

    public async Task<FbMe> MeAsync(string token, CancellationToken ct)
    {
        var doc = await SendAsync(HttpMethod.Get, Url("me?fields=id,name"), token, null, ct);
        return new(Str(doc, "id") ?? "", Str(doc, "name") ?? "");
    }

    public async Task<List<FbPage>> PagesAsync(string token, CancellationToken ct)
    {
        var pages = new List<FbPage>();
        string? after = null;
        for (var i = 0; i < 20; i++) // tối đa 2 000 trang
        {
            var path = "me/accounts?fields=id,name,category,link,picture%7Burl%7D,access_token&limit=100" + (after is null ? "" : $"&after={Uri.EscapeDataString(after)}");
            var doc = await SendAsync(HttpMethod.Get, Url(path), token, null, ct);
            if (doc.TryGetProperty("data", out var data) && data.ValueKind == JsonValueKind.Array)
                foreach (var p in data.EnumerateArray())
                {
                    var pic = p.TryGetProperty("picture", out var pc) && pc.TryGetProperty("data", out var pd) ? Str(pd, "url") : null;
                    pages.Add(new(Str(p, "id") ?? "", Str(p, "name") ?? "", Str(p, "category"), Str(p, "link"), pic, Str(p, "access_token")));
                }
            after = doc.TryGetProperty("paging", out var paging) && paging.TryGetProperty("next", out _)
                    && paging.TryGetProperty("cursors", out var cur) ? Str(cur, "after") : null;
            if (after is null) break;
        }
        return [.. pages.Where(p => p.Id.Length > 0)];
    }

    public async Task<List<SocialTokenPermission>> PermissionsAsync(string token, CancellationToken ct)
    {
        var perms = new List<SocialTokenPermission>();
        string? after = null;
        for (var i = 0; i < 10; i++)
        {
            // Phân trang bằng cursor after (link "next" chứa token → không theo)
            var path = "me/permissions?limit=100" + (after is null ? "" : $"&after={Uri.EscapeDataString(after)}");
            var doc = await SendAsync(HttpMethod.Get, Url(path), token, null, ct);
            if (doc.TryGetProperty("data", out var data) && data.ValueKind == JsonValueKind.Array)
                foreach (var p in data.EnumerateArray())
                    if (Str(p, "permission") is { Length: > 0 } name) perms.Add(new(name, Str(p, "status") ?? ""));
            after = doc.TryGetProperty("paging", out var paging) && paging.TryGetProperty("next", out _)
                    && paging.TryGetProperty("cursors", out var cur) ? Str(cur, "after") : null;
            if (after is null) break;
        }
        return perms;
    }

    private const string PostFields =
        "id,message,created_time,permalink_url,full_picture,status_type,is_hidden,shares,reactions.summary(total_count).limit(0),comments.summary(total_count).limit(0)";

    public async Task<List<FbPagePost>> PagePostsAsync(string pageId, string pageToken, int limit, CancellationToken ct)
    {
        var posts = new List<FbPagePost>();
        string? after = null;
        while (posts.Count < limit)
        {
            // Phân trang bằng cursor after tới khi đủ (link "next" chứa token → không theo)
            var path = $"{Uri.EscapeDataString(pageId)}/published_posts?fields={Uri.EscapeDataString(PostFields)}&limit={Math.Min(100, limit - posts.Count)}"
                       + (after is null ? "" : $"&after={Uri.EscapeDataString(after)}");
            var doc = await SendAsync(HttpMethod.Get, Url(path), pageToken, null, ct);
            var got = 0;
            if (doc.TryGetProperty("data", out var data) && data.ValueKind == JsonValueKind.Array)
                foreach (var p in data.EnumerateArray())
                {
                    if (Str(p, "id") is not { Length: > 0 } id || posts.Count >= limit) continue;
                    got++;
                    var created = DateTimeOffset.TryParse(Str(p, "created_time"), System.Globalization.CultureInfo.InvariantCulture,
                        System.Globalization.DateTimeStyles.AssumeUniversal, out var c) ? c.ToUniversalTime() : DateTimeOffset.UnixEpoch;
                    posts.Add(new(id, Str(p, "message"), created, SocialRules.AbsolutePermalink(Str(p, "permalink_url")), Str(p, "full_picture"),
                        Str(p, "status_type"), Total(p, "reactions"), Total(p, "comments"),
                        p.TryGetProperty("shares", out var sh) && sh.ValueKind == JsonValueKind.Object ? Int(sh, "count") ?? 0 : 0,
                        p.TryGetProperty("is_hidden", out var hid) && hid.ValueKind is JsonValueKind.True or JsonValueKind.False ? hid.GetBoolean() : null));
                }
            after = doc.TryGetProperty("paging", out var paging) && paging.TryGetProperty("next", out _)
                    && paging.TryGetProperty("cursors", out var cur) ? Str(cur, "after") : null;
            if (after is null || got == 0) break;
        }
        return posts;
    }

    /// <summary><c>{"reactions":{"summary":{"total_count":N}}}</c> → N (thiếu → 0).</summary>
    private static int Total(JsonElement post, string edge) =>
        post.TryGetProperty(edge, out var e) && e.ValueKind == JsonValueKind.Object && e.TryGetProperty("summary", out var s) && s.ValueKind == JsonValueKind.Object
            ? Int(s, "total_count") ?? 0 : 0;

    public async Task SetPostHiddenAsync(string postId, string pageToken, bool hidden, CancellationToken ct) =>
        EnsureSuccess(await PostAsync(Url(Uri.EscapeDataString(postId)), pageToken, [new("is_hidden", hidden ? "true" : "false")], ct));

    public async Task DeletePostAsync(string postId, string pageToken, CancellationToken ct) =>
        EnsureSuccess(await SendAsync(HttpMethod.Delete, Url(Uri.EscapeDataString(postId)), pageToken, null, ct));

    private const string CommentFields = "id,message,from{id,name,picture},created_time,like_count,comment_count,attachment,can_reply_privately";

    public async Task<FbCommentPage> CommentsAsync(string objectId, string pageToken, bool topLevel, string? after, int limit, CancellationToken ct)
    {
        var path = $"{Uri.EscapeDataString(objectId)}/comments?fields={Uri.EscapeDataString(CommentFields)}"
                   + (topLevel ? "&filter=toplevel&order=reverse_chronological" : "&order=chronological")
                   + $"&limit={limit}" + (string.IsNullOrEmpty(after) ? "" : $"&after={Uri.EscapeDataString(after)}");
        var doc = await SendAsync(HttpMethod.Get, Url(path), pageToken, null, ct);
        var items = new List<FbComment>();
        if (doc.TryGetProperty("data", out var data) && data.ValueKind == JsonValueKind.Array)
            foreach (var c in data.EnumerateArray())
            {
                if (Str(c, "id") is not { Length: > 0 } id) continue;
                var from = c.TryGetProperty("from", out var f) && f.ValueKind == JsonValueKind.Object ? f : default;
                var pic = from.ValueKind == JsonValueKind.Object && from.TryGetProperty("picture", out var pc) && pc.ValueKind == JsonValueKind.Object
                          && pc.TryGetProperty("data", out var pd) ? Str(pd, "url") : null;
                var att = c.TryGetProperty("attachment", out var a) && a.ValueKind == JsonValueKind.Object ? a : default;
                var img = att.ValueKind == JsonValueKind.Object && att.TryGetProperty("media", out var m) && m.ValueKind == JsonValueKind.Object
                          && m.TryGetProperty("image", out var im) ? Str(im, "src") : null;
                var created = DateTimeOffset.TryParse(Str(c, "created_time"), System.Globalization.CultureInfo.InvariantCulture,
                    System.Globalization.DateTimeStyles.AssumeUniversal, out var t) ? t.ToUniversalTime() : DateTimeOffset.UnixEpoch;
                items.Add(new(id, Str(c, "message"), Str(from, "id"), Str(from, "name"), pic, created, Int(c, "like_count") ?? 0,
                    Int(c, "comment_count") ?? 0, Str(att, "type"), img, Str(att, "url")));
            }
        // Cursor after (link "next" chứa token → không theo); không có "next" = hết
        var next = doc.TryGetProperty("paging", out var paging) && paging.ValueKind == JsonValueKind.Object && paging.TryGetProperty("next", out _)
                   && paging.TryGetProperty("cursors", out var cur) ? Str(cur, "after") : null;
        return new(items, items.Count == 0 ? null : next);
    }

    public async Task<string> ReplyCommentAsync(string commentId, string pageToken, string message, CancellationToken ct) =>
        Str(await PostAsync(Url($"{Uri.EscapeDataString(commentId)}/comments"), pageToken, [new("message", message)], ct), "id") ?? throw Unexpected();

    /// <summary>Graph trả <c>{"success":false}</c> (hiếm) → lỗi đọc được.</summary>
    private static void EnsureSuccess(JsonElement doc)
    {
        if (doc.ValueKind == JsonValueKind.Object && doc.TryGetProperty("success", out var ok) && ok.ValueKind == JsonValueKind.False)
            throw new GraphException(new(null, null, null, "Facebook không thực hiện được yêu cầu"));
    }

    public async Task<FbPublished> PublishAsync(string pageId, string pageToken, string message, string? link, IReadOnlyList<FbMediaRef> media,
        CancellationToken ct)
    {
        string id;
        if (media.Count == 1 && media[0].Kind == SocialMediaKind.Video)
        {
            var doc = await PostAsync(Url($"{pageId}/videos", video: true), pageToken, [new("file_url", media[0].Url), new("description", message)], ct,
                VideoHttpClientName);
            id = Str(doc, "id") ?? throw Unexpected();
        }
        else if (media.Count == 1)
        {
            var doc = await PostAsync(Url($"{pageId}/photos"), pageToken, [new("url", media[0].Url), new("caption", message)], ct);
            id = Str(doc, "post_id") ?? Str(doc, "id") ?? throw Unexpected();
        }
        else if (media.Count > 1)
        {
            var fields = new List<KeyValuePair<string, string>> { new("message", message) };
            for (var i = 0; i < media.Count; i++)
            {
                var photo = await PostAsync(Url($"{pageId}/photos"), pageToken, [new("url", media[i].Url), new("published", "false")], ct);
                fields.Add(new($"attached_media[{i}]", JsonSerializer.Serialize(new { media_fbid = Str(photo, "id") ?? throw Unexpected() })));
            }
            id = Str(await PostAsync(Url($"{pageId}/feed"), pageToken, fields, ct), "id") ?? throw Unexpected();
        }
        else
        {
            var fields = new List<KeyValuePair<string, string>> { new("message", message) };
            if (link is not null) fields.Add(new("link", link));
            id = Str(await PostAsync(Url($"{pageId}/feed"), pageToken, fields, ct), "id") ?? throw Unexpected();
        }

        // Link bài: không lấy được không sao (bài đã đăng)
        string? permalink = null;
        try { permalink = Str(await SendAsync(HttpMethod.Get, Url($"{id}?fields=permalink_url"), pageToken, null, ct), "permalink_url"); }
        catch (GraphException) { }
        return new(id, SocialRules.AbsolutePermalink(permalink));
    }

    private static GraphException Unexpected() => new(new(null, null, null, "Facebook trả về dữ liệu không như mong đợi"));

    private Task<JsonElement> PostAsync(string url, string token, List<KeyValuePair<string, string>> fields, CancellationToken ct,
        string client = HttpClientName) =>
        SendAsync(HttpMethod.Post, url, token, new FormUrlEncodedContent(fields), ct, client);

    private async Task<JsonElement> SendAsync(HttpMethod method, string url, string token, HttpContent? body, CancellationToken ct,
        string client = HttpClientName)
    {
        using var req = new HttpRequestMessage(method, url) { Content = body };
        req.Headers.Authorization = new AuthenticationHeaderValue("Bearer", token);
        using var res = await factory.CreateClient(client).SendAsync(req, ct);
        var text = await res.Content.ReadAsStringAsync(ct);
        JsonElement doc;
        try { doc = JsonDocument.Parse(text.Length == 0 ? "{}" : text).RootElement.Clone(); }
        catch (JsonException) { throw new GraphException(new((int)res.StatusCode, null, null, $"Facebook trả về lỗi HTTP {(int)res.StatusCode}")); }
        if (doc.ValueKind == JsonValueKind.Object && doc.TryGetProperty("error", out var err))
        {
            var msg = Str(err, "error_user_msg") ?? Str(err, "message") ?? $"Lỗi HTTP {(int)res.StatusCode}";
            throw new GraphException(new((int)res.StatusCode, Int(err, "code"), Int(err, "error_subcode"), msg));
        }
        if (!res.IsSuccessStatusCode) throw new GraphException(new((int)res.StatusCode, null, null, $"Facebook trả về lỗi HTTP {(int)res.StatusCode}"));
        return doc;
    }

    private static string? Str(JsonElement e, string name) =>
        e.ValueKind == JsonValueKind.Object && e.TryGetProperty(name, out var v)
            ? v.ValueKind switch { JsonValueKind.String => v.GetString(), JsonValueKind.Number => v.GetRawText(), _ => null }
            : null;

    private static int? Int(JsonElement e, string name) =>
        e.ValueKind == JsonValueKind.Object && e.TryGetProperty(name, out var v) && v.ValueKind == JsonValueKind.Number && v.TryGetInt32(out var i) ? i : null;
}
