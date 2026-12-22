using System.Text.Json;

namespace OfficeHub.Modules.Assets.Domain;

public sealed record SocialTokenPermission(string Permission, string Status);

public sealed record SocialRequiredPermission(string Permission, string Impact);

public enum SocialPublishError { Retry, Unknown, Fail }

public static class SocialRules
{

    public const string FacebookApiPrefix = "/social/facebook";

    public static string? CannotAssign(SocialAccountStatus status, Guid? currentHolder, bool employeeActive)
    {
        if (status == SocialAccountStatus.Disabled) return "Tài khoản đã ngừng dùng";
        if (currentHolder is not null) return "Tài khoản đang giao cho người khác, hãy thu hồi trước";
        if (!employeeActive) return "Nhân viên đã nghỉ việc hoặc không tồn tại";
        return null;
    }

    public static string? CannotDisable(Guid? currentHolder) => currentHolder is null ? null : "Hãy thu hồi tài khoản trước khi ngừng dùng";

    public static bool CanPublish(bool isHr, Guid? viewerEmployeeId, SocialAccountStatus status, Guid? holder) =>
        status == SocialAccountStatus.Active && (isHr || (viewerEmployeeId is { } e && holder == e));

    public const int MaxMessageLength = 63_206;
    public const int MaxImages = 10;
    public const int MaxPages = 50;
    public const long MaxImageBytes = 10L * 1024 * 1024;
    public const long MaxVideoBytes = 1024L * 1024 * 1024;
    public static readonly TimeSpan MinScheduleLead = TimeSpan.FromMinutes(2);
    public static readonly TimeSpan MaxScheduleLead = TimeSpan.FromDays(180);
    public static readonly TimeSpan UploadUrlTtl = TimeSpan.FromMinutes(30);
    public static readonly TimeSpan FetchUrlTtl = TimeSpan.FromHours(2);

    private static readonly Dictionary<string, string> ImageTypes = new()
    {
        [".jpg"] = "image/jpeg", [".jpeg"] = "image/jpeg", [".png"] = "image/png", [".gif"] = "image/gif", [".webp"] = "image/webp",
    };
    private static readonly Dictionary<string, string> VideoTypes = new() { [".mp4"] = "video/mp4", [".mov"] = "video/quicktime" };

    public static (SocialMediaKind Kind, string ContentType, string? Error) ClassifyMedia(string fileName, long size)
    {
        var ext = Path.GetExtension(fileName).ToLowerInvariant();
        if (ImageTypes.TryGetValue(ext, out var img))
            return (SocialMediaKind.Image, img, size <= 0 ? "Tệp rỗng" : size > MaxImageBytes ? "Ảnh tối đa 10 MB" : null);
        if (VideoTypes.TryGetValue(ext, out var vid))
            return (SocialMediaKind.Video, vid, size <= 0 ? "Tệp rỗng" : size > MaxVideoBytes ? "Video tối đa 1 GB" : null);
        return (SocialMediaKind.Image, "application/octet-stream", "Chỉ nhận ảnh JPG, PNG, GIF, WEBP hoặc video MP4, MOV");
    }

    public static List<(string Field, string Message)> ValidatePost(string? message, string? link, int pages, IReadOnlyList<SocialMediaKind> media,
        DateTimeOffset? scheduledAt, DateTimeOffset now)
    {
        var e = new List<(string, string)>();
        var msg = message?.Trim() ?? "";
        if (msg.Length == 0 && string.IsNullOrWhiteSpace(link) && media.Count == 0) e.Add(("message", "Nhập nội dung, link hoặc chọn ảnh / video"));
        if (msg.Length > MaxMessageLength) e.Add(("message", $"Nội dung tối đa {MaxMessageLength:N0} ký tự"));
        if (!string.IsNullOrWhiteSpace(link))
        {
            if (link.Trim().Length > 2000 || !Uri.TryCreate(link.Trim(), UriKind.Absolute, out var u) || (u.Scheme != "http" && u.Scheme != "https"))
                e.Add(("link", "Link phải bắt đầu bằng http:// hoặc https://"));
            else if (media.Count > 0) e.Add(("link", "Bài có ảnh / video không gắn được link xem trước — dán link vào nội dung"));
        }
        if (pages == 0) e.Add(("pageIds", "Chọn ít nhất một trang"));
        else if (pages > MaxPages) e.Add(("pageIds", $"Tối đa {MaxPages} trang mỗi bài"));
        var videos = media.Count(m => m == SocialMediaKind.Video);
        if (videos > 0 && media.Count > 1) e.Add(("mediaIds", "Mỗi bài chỉ một video và không kèm ảnh"));
        else if (media.Count > MaxImages) e.Add(("mediaIds", $"Tối đa {MaxImages} ảnh mỗi bài"));
        if (scheduledAt is { } at)
        {
            if (at < now + MinScheduleLead) e.Add(("scheduledAt", "Giờ hẹn phải sau hiện tại ít nhất 2 phút"));
            else if (at > now + MaxScheduleLead) e.Add(("scheduledAt", "Chỉ hẹn trước tối đa 180 ngày"));
        }
        return e;
    }

    public static SocialPostStatus PostStatus(IReadOnlyCollection<SocialTargetStatus> targets)
    {
        if (targets.Count == 0) return SocialPostStatus.Cancelled;
        if (targets.Any(t => t == SocialTargetStatus.Publishing)) return SocialPostStatus.Publishing;
        if (targets.Any(t => t == SocialTargetStatus.Pending)) return SocialPostStatus.Scheduled;
        var ok = targets.Count(t => t == SocialTargetStatus.Published);
        var failed = targets.Count(t => t == SocialTargetStatus.Failed);
        if (ok > 0) return failed > 0 ? SocialPostStatus.PartiallyFailed : SocialPostStatus.Published;
        return failed > 0 ? SocialPostStatus.Failed : SocialPostStatus.Cancelled;
    }

    public static string? CannotEditPost(IReadOnlyCollection<(SocialTargetStatus Status, int Attempts)> targets)
    {
        if (targets.Any(t => t.Status == SocialTargetStatus.Publishing)) return "Bài đang được đăng, không sửa được nữa";
        if (targets.Any(t => t.Status is SocialTargetStatus.Published or SocialTargetStatus.Failed))
            return "Bài đã gửi lên Facebook (đã đăng hoặc lỗi) ở ít nhất một trang, không sửa được — huỷ phần còn chờ rồi tạo bài mới";
        if (targets.Any(t => t.Status == SocialTargetStatus.Pending && t.Attempts > 0))
            return "Bài đang chờ thử lại sau lỗi tạm thời, không sửa được — huỷ rồi tạo bài mới";
        if (!targets.Any(t => t.Status == SocialTargetStatus.Pending)) return "Bài không còn trang nào đang chờ đăng";
        return null;
    }

    public static bool CanEditAuthor(bool isHr, Guid viewerUserId, Guid authorUserId) => isHr || viewerUserId == authorUserId;

    public const string PostDeletedReason = "Bài đã bị xoá khỏi danh sách OfficeHub, chỉ còn xem lại";

    public static string? CannotDeletePost(IReadOnlyCollection<SocialTargetStatus> targets)
    {
        if (targets.Any(t => t == SocialTargetStatus.Publishing)) return "Bài đang được đăng, chờ đăng xong rồi mới xoá được";
        if (targets.Any(t => t == SocialTargetStatus.Pending)) return "Bài còn trang đang chờ đăng — bấm Huỷ phần chưa đăng trước rồi mới xoá";
        return null;
    }

    public static bool CanDeletePost(bool isHr, Guid viewerUserId, Guid authorUserId) => isHr || viewerUserId == authorUserId;

    public static bool CanViewDeletedPosts(bool isHr) => isHr;

    public static readonly IReadOnlyList<SocialRequiredPermission> RequiredPermissions =
    [
        new("pages_show_list", "không lấy được danh sách trang"),
        new("pages_manage_posts", "không đăng bài lên trang được"),
        new("pages_read_engagement", "không đọc bài / tương tác được (Facebook cũng cần quyền này để đăng bài)"),
        new("business_management", "không truy cập được các trang được gán qua Business Manager"),
        new("pages_read_user_content", "không đồng bộ được bài viết / số bình luận của trang"),
        new(EngagementPermission, "không trả lời được bình luận dưới tên Trang"),
    ];

    public const string EngagementPermission = "pages_manage_engagement";

    public static bool IsRequiredPermission(string permission) => RequiredPermissions.Any(r => r.Permission == permission);

    public static List<SocialRequiredPermission> MissingPermissions(IEnumerable<SocialTokenPermission> permissions)
    {
        var granted = permissions.Where(p => p.Status == "granted").Select(p => p.Permission).ToHashSet();
        return [.. RequiredPermissions.Where(r => !granted.Contains(r.Permission))];
    }

    private static readonly JsonSerializerOptions PermJson = new(JsonSerializerDefaults.Web);

    public static string SerializePermissions(IEnumerable<SocialTokenPermission> permissions) =>
        JsonSerializer.Serialize(permissions.Where(p => !string.IsNullOrWhiteSpace(p.Permission))
            .Select(p => new SocialTokenPermission(p.Permission.Trim(), (p.Status ?? "").Trim().ToLowerInvariant()))
            .DistinctBy(p => p.Permission).OrderBy(p => p.Permission, StringComparer.Ordinal).ToList(), PermJson);

    // Postgres jsonb sắp lại khoá / thêm dấu cách → so theo nội dung, không so chuỗi
    public static bool SamePermissions(string? stored, string fresh) =>
        ParsePermissions(stored) is { } old && SerializePermissions(old) == fresh;

    public static List<SocialTokenPermission>? ParsePermissions(string? json)
    {
        if (string.IsNullOrWhiteSpace(json)) return null;
        try { return JsonSerializer.Deserialize<List<SocialTokenPermission>>(json, PermJson)?.Where(p => p.Permission is not null).ToList(); }
        catch (JsonException) { return null; }
    }

    public const int MaxAttempts = 3;
    public static readonly TimeSpan StuckAfter = TimeSpan.FromMinutes(15);

    public static bool IsTransient(int? httpStatus, int? code) =>
        code is 1 or 2 or 4 or 17 or 32 or 341 or 368 or 613 || httpStatus is >= 500 and < 600 || httpStatus == 429;

    public static SocialPublishError ClassifyPublishError(int? httpStatus, int? code) =>
        httpStatus == 429 || code is 4 or 17 or 32 or 341 or 613 ? SocialPublishError.Retry
        : httpStatus is >= 500 and < 600 || code is 1 or 2 ? SocialPublishError.Unknown
        : SocialPublishError.Fail;

    public const string UnknownResultError = "Không rõ kết quả, kiểm tra Trang trước khi đăng lại";
    public const string SystemPublishError = "Lỗi hệ thống khi đăng, liên hệ quản trị viên — kiểm tra Trang trước khi đăng lại";
    public const string StuckError = UnknownResultError + " (máy chủ dừng khi đang đăng)";

    // Facebook tự tải tệp từ file_url rồi mới trả kết quả → video cần timeout dài; link S3 phải còn hạn lâu hơn timeout đó
    public static readonly TimeSpan GraphTimeout = TimeSpan.FromSeconds(120);
    public static readonly TimeSpan VideoPublishTimeout = TimeSpan.FromMinutes(10);

    public static readonly TimeSpan AbandonedUploadAfter = TimeSpan.FromDays(1);
    public static readonly TimeSpan OrphanMediaAfter = TimeSpan.FromDays(3);
    public static readonly TimeSpan MediaAttachWindow = TimeSpan.FromDays(2);
    public static readonly TimeSpan MediaCleanupInterval = TimeSpan.FromDays(1);

    public static System.Linq.Expressions.Expression<Func<SocialMedia, bool>> StaleMedia(DateTimeOffset now)
    {
        var abandoned = now - AbandonedUploadAfter;
        var orphan = now - OrphanMediaAfter;
        return m => m.PostId == null && ((!m.Ready && m.CreatedAt < abandoned) || (m.Ready && m.CreatedAt < orphan));
    }

    public static string? CancelPublishingNote(int publishing) => publishing > 0 ? $"{publishing} trang đang đăng, không huỷ được" : null;

    public static bool MediaTooOld(DateTimeOffset createdAt, DateTimeOffset now) => now - createdAt > MediaAttachWindow;
    public const string MediaTooOldError = "Ảnh / video tải lên đã quá 2 ngày — bỏ ra rồi tải lên lại";

    public static bool IsTokenError(int? code) => code is 190 or 102;

    public static readonly TimeSpan TokenCheckInterval = TimeSpan.FromHours(5);
    public static readonly TimeSpan TokenCheckFirstDelay = TimeSpan.FromMinutes(3);

    public static bool MarksTokenInvalid(int? httpStatus, int? code) => !IsTransient(httpStatus, code);

    public static bool ShouldAlertTokenInvalid(SocialTokenStatus before) => before != SocialTokenStatus.Invalid;

    public static IReadOnlyList<Guid> TokenAlertRecipients(Guid? holderUserId, IEnumerable<Guid> hrUserIds, IEnumerable<Guid> adminUserIds) =>
        [.. (holderUserId is { } h ? new[] { h } : []).Concat(hrUserIds).Concat(adminUserIds).Distinct()];

    public const int PagePostsLimit = 100;
    public static readonly TimeSpan PostsSyncCooldown = TimeSpan.FromMinutes(1);

    public static bool PostsSyncTooSoon(DateTimeOffset? lastAttempt, DateTimeOffset now) => lastAttempt is { } t && now - t < PostsSyncCooldown;

    public static bool CanViewPage(bool isHr, Guid? viewerEmployeeId, SocialAccountStatus status, Guid? holder) =>
        isHr || (status == SocialAccountStatus.Active && viewerEmployeeId is { } e && holder == e);

    public static bool CanModeratePagePost(bool isHr, Guid? viewerEmployeeId, SocialAccountStatus status, Guid? holder) =>
        CanViewPage(isHr, viewerEmployeeId, status, holder);

    public static string? CannotModeratePagePost(bool pageActive, bool hasPageToken, bool deleted)
    {
        if (deleted) return "Bài đã bị xoá trên Facebook";
        if (!pageActive) return "Trang không còn trong BM — đồng bộ lại BM để kiểm tra";
        if (!hasPageToken) return "Chưa có quyền với trang này — nhờ HR kiểm tra quyền System User rồi đồng bộ lại BM";
        return null;
    }

    public static bool IsPostGone(int? httpStatus, int? code, int? subcode) => httpStatus == 404 || (code == 100 && subcode == 33);

    public static string ModerationError(int? code, string message) =>
        code is 10 or (>= 200 and < 300)
            ? $"Facebook từ chối: {message} — chỉ ẩn / xoá được bài do Trang đăng; kiểm tra quyền pages_manage_posts / pages_manage_engagement của token BM"
            : $"Facebook từ chối: {message}";

    public const int CommentsPageSize = 25;
    public const int MaxReplyLength = 8000;
    public static readonly TimeSpan ReplyDedupeWindow = TimeSpan.FromSeconds(30);

    public static string NormalizeReply(string? message) => message?.Trim() ?? "";

    public static string? ValidateReply(string? message)
    {
        var msg = NormalizeReply(message);
        if (msg.Length == 0) return "Nhập nội dung trả lời";
        if (msg.Length > MaxReplyLength) return $"Trả lời tối đa {MaxReplyLength:N0} ký tự";
        return null;
    }

    public static bool IsDuplicateReply(string previousMessage, DateTimeOffset previousAt, string message, DateTimeOffset now) =>
        NormalizeReply(previousMessage) == NormalizeReply(message) && now - previousAt >= TimeSpan.Zero && now - previousAt < ReplyDedupeWindow;

    public static string? CannotReply(bool pageActive, bool hasPageToken, bool postDeleted, SocialTokenStatus tokenStatus,
        IReadOnlyCollection<SocialTokenPermission>? permissions)
    {
        if (postDeleted) return "Bài đã bị xoá trên Facebook";
        if (!pageActive) return "Trang không còn trong BM — đồng bộ lại BM để kiểm tra";
        if (!hasPageToken) return "Chưa có quyền với trang này — nhờ HR kiểm tra quyền System User rồi đồng bộ lại BM";
        if (tokenStatus == SocialTokenStatus.Invalid) return "Token BM đang lỗi — HR cần cập nhật token tại Tài sản → MXH";
        if (permissions is not null && !permissions.Any(p => p.Permission == EngagementPermission && p.Status == "granted"))
            return $"Token thiếu quyền {EngagementPermission} — người giữ BM tạo lại token có quyền này rồi lưu ở Tài sản → MXH";
        return null;
    }

    public static string CommentError(int? code, string message) =>
        code is 10 or (>= 200 and < 300)
            ? $"Token thiếu quyền {EngagementPermission} ({message}) — người giữ BM tạo lại token có quyền này"
            : $"Facebook từ chối: {message}";

    public static bool IsCommentId(string? id) =>
        id is { Length: > 0 and <= 100 } && id.All(c => char.IsAsciiDigit(c) || c == '_');

    public static TimeSpan Backoff(int attempts) => attempts <= 1 ? TimeSpan.FromMinutes(1) : TimeSpan.FromMinutes(5);

    public static string MediaKey(DateTimeOffset now, Guid id, string fileName)
    {
        var safe = new string(fileName.Select(c => char.IsAsciiLetterOrDigit(c) || c is '.' or '-' or '_' ? c : '_').ToArray()).Trim('_');
        return $"assets/social/{now:yyyyMM}/{id:N}/{(safe.Length == 0 ? "file" : safe)}";
    }

    /// <summary>Permalink Facebook có thể là đường dẫn tương đối (video) → thêm https://www.facebook.com.</summary>
    public static string? AbsolutePermalink(string? permalink) =>
        string.IsNullOrWhiteSpace(permalink) ? null
        : permalink.StartsWith("http", StringComparison.OrdinalIgnoreCase) ? permalink
        : "https://www.facebook.com" + (permalink.StartsWith('/') ? "" : "/") + permalink;
}
