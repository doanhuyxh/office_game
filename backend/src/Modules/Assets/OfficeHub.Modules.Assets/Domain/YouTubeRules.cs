using System.Text.RegularExpressions;

namespace OfficeHub.Modules.Assets.Domain;

/// <summary>Cách người dùng chỉ ra kênh: ID <c>UC…</c>, <c>@handle</c> hoặc tên người dùng cũ (link <c>/user/…</c>).</summary>
public enum YouTubeRefKind { ChannelId, Handle, Username }

/// <summary>Kênh đã phân tích từ chuỗi người dùng nhập.</summary>
public sealed record YouTubeChannelRef(YouTubeRefKind Kind, string Value);

/// <summary>Quy tắc thuần (có test) cho kênh YouTube (TEST-297): phân tích link / handle / ID, thời lượng ISO 8601, chu kỳ đồng bộ, lỗi API.</summary>
public static partial class YouTubeRules
{
    /// <summary>Tiền tố API trong nhóm <c>/api/assets</c>.</summary>
    public const string ApiPrefix = "/social/youtube";

    /// <summary>Số video mới nhất lấy về mỗi kênh mỗi lần đồng bộ.</summary>
    public const int MaxVideos = 500;
    /// <summary>Tối đa của YouTube cho <c>playlistItems.list</c> / số ID mỗi lần <c>videos.list</c>.</summary>
    public const int PageSize = 50;

    /// <summary>Job đồng bộ mọi kênh đang dùng.</summary>
    public static readonly TimeSpan SyncInterval = TimeSpan.FromHours(6);
    /// <summary>Lần chạy đầu của job sau khi Api khởi động.</summary>
    public static readonly TimeSpan SyncFirstDelay = TimeSpan.FromMinutes(4);
    /// <summary>Bấm "Đồng bộ" lại trong khoảng này → bị chặn.</summary>
    public static readonly TimeSpan ManualSyncCooldown = TimeSpan.FromMinutes(1);
    public static readonly TimeSpan HttpTimeout = TimeSpan.FromSeconds(20);

    public const string NoApiKeyError = "Chưa cấu hình khoá YouTube";
    public const string IdOnlyError = "Chưa cấu hình khoá YouTube nên chỉ nhận ID kênh bắt đầu bằng UC";
    public const string InvalidRefError = "Nhập link kênh, @handle hoặc ID kênh (UC…)";
    public const string CustomUrlError = "Link dạng /c/… không tra được qua API — hãy dùng link @handle hoặc ID kênh (UC…)";

    [GeneratedRegex("^UC[A-Za-z0-9_-]{22}$")]
    private static partial Regex ChannelIdRe();

    /// <summary>Handle YouTube: 3–30 ký tự chữ (mọi ngôn ngữ), số, <c>._-</c>.</summary>
    [GeneratedRegex(@"^[\p{L}\p{M}\p{N}._-]{3,30}$")]
    private static partial Regex HandleRe();

    [GeneratedRegex("^[A-Za-z0-9]{1,50}$")]
    private static partial Regex UsernameRe();

    public static bool IsChannelId(string? s) => s is not null && ChannelIdRe().IsMatch(s);

    /// <summary>
    /// Phân tích chuỗi người dùng nhập — chỉ xử lý chuỗi, KHÔNG tải URL. Nhận: <c>UC…</c>; <c>@handle</c>; link <c>youtube.com/channel/UC…</c>,
    /// <c>youtube.com/@handle</c>, <c>youtube.com/user/ten</c> (có / không <c>https://</c>, <c>www.</c>, <c>m.</c>, đuôi <c>/videos</c>, <c>?…</c>).
    /// Lỗi → <c>Error</c> tiếng Việt.
    /// </summary>
    public static (YouTubeChannelRef? Ref, string? Error) ParseChannelRef(string? input)
    {
        var s = input?.Trim() ?? "";
        if (s.Length == 0 || s.Length > 300) return (null, InvalidRefError);
        if (IsChannelId(s)) return (new(YouTubeRefKind.ChannelId, s), null);
        if (s.StartsWith('@')) return Handle(s[1..]);
        var url = s.Contains("://", StringComparison.Ordinal) ? s : "https://" + s;
        if (!Uri.TryCreate(url, UriKind.Absolute, out var uri) || uri.Scheme is not ("http" or "https")) return (null, InvalidRefError);
        var host = uri.Host.ToLowerInvariant();
        if (host is not ("youtube.com" or "www.youtube.com" or "m.youtube.com")) return (null, InvalidRefError);
        var parts = Uri.UnescapeDataString(uri.AbsolutePath).Split('/', StringSplitOptions.RemoveEmptyEntries);
        if (parts.Length == 0) return (null, InvalidRefError);
        if (parts[0].StartsWith('@')) return Handle(parts[0][1..]);
        if (parts.Length < 2) return (null, InvalidRefError);
        return parts[0].ToLowerInvariant() switch
        {
            "channel" => IsChannelId(parts[1]) ? (new(YouTubeRefKind.ChannelId, parts[1]), null) : (null, "ID kênh phải bắt đầu bằng UC và dài 24 ký tự"),
            "user" => UsernameRe().IsMatch(parts[1]) ? (new(YouTubeRefKind.Username, parts[1]), null) : (null, InvalidRefError),
            "c" => (null, CustomUrlError),
            _ => (null, InvalidRefError),
        };
    }

    private static (YouTubeChannelRef?, string?) Handle(string h) =>
        HandleRe().IsMatch(h) ? (new(YouTubeRefKind.Handle, "@" + h), null) : (null, "Handle không hợp lệ (3–30 ký tự chữ, số, . _ -)");

    /// <summary>
    /// Thời lượng ISO 8601 của YouTube (<c>PT1H2M3S</c>, <c>P1DT2H</c>, <c>PT45S</c>, <c>P0D</c>) → giây; chuỗi lạ / trống → null.
    /// </summary>
    public static int? ParseDuration(string? iso)
    {
        if (string.IsNullOrWhiteSpace(iso)) return null;
        var m = DurationRe().Match(iso.Trim());
        if (!m.Success || iso.Trim() is "P" or "PT") return null;
        long N(string g) => m.Groups[g].Success ? long.Parse(m.Groups[g].Value, System.Globalization.CultureInfo.InvariantCulture) : 0;
        var total = N("w") * 604800 + N("d") * 86400 + N("h") * 3600 + N("m") * 60 + N("s");
        return total > int.MaxValue ? null : (int)total;
    }

    [GeneratedRegex(@"^P(?:(?<w>\d+)W)?(?:(?<d>\d+)D)?(?:T(?:(?<h>\d+)H)?(?:(?<m>\d+)M)?(?:(?<s>\d+)S)?)?$")]
    private static partial Regex DurationRe();

    /// <summary>Hiển thị thời lượng: <c>1:35</c>, <c>1:02:03</c>.</summary>
    public static string FormatDuration(int seconds) =>
        seconds >= 3600 ? $"{seconds / 3600}:{seconds % 3600 / 60:00}:{seconds % 60:00}" : $"{seconds / 60}:{seconds % 60:00}";

    /// <summary>Bấm "Đồng bộ" lại quá sớm → số giây còn phải chờ; null = được đồng bộ.</summary>
    public static int? CooldownLeft(DateTimeOffset? lastAttempt, DateTimeOffset now) =>
        lastAttempt is { } t && now - t < ManualSyncCooldown ? (int)Math.Ceiling((ManualSyncCooldown - (now - t)).TotalSeconds) : null;

    /// <summary>
    /// Lỗi YouTube Data API → câu tiếng Việt cho HR (theo <c>error.errors[0].reason</c>, rồi HTTP status). Không chứa khoá.
    /// </summary>
    public static string DescribeError(int httpStatus, string? reason) => reason switch
    {
        "quotaExceeded" or "dailyLimitExceeded" => "YouTube báo đã hết hạn mức gọi trong ngày; hệ thống sẽ tự thử lại sau",
        "rateLimitExceeded" or "userRateLimitExceeded" => "YouTube báo gọi quá nhanh; thử lại sau ít phút",
        "keyInvalid" or "keyExpired" or "badRequest" when httpStatus == 400 => "Khoá YouTube không hợp lệ — quản trị viên kiểm tra khoá ở Hệ thống → Cấu hình → YouTube",
        "accessNotConfigured" => "Khoá YouTube chưa bật YouTube Data API v3 trong Google Cloud",
        "forbidden" or "ipRefererBlocked" or "keyServiceBlocked" => "Khoá YouTube bị chặn gọi YouTube Data API — kiểm tra giới hạn của khoá trong Google Cloud",
        "playlistNotFound" or "channelNotFound" => "Không tìm thấy kênh / danh sách video trên YouTube",
        _ => httpStatus switch
        {
            400 => "YouTube từ chối yêu cầu (khoá hoặc tham số không hợp lệ)",
            403 => "YouTube từ chối truy cập (khoá bị giới hạn hoặc hết hạn mức)",
            404 => "Không tìm thấy kênh / danh sách video trên YouTube",
            429 => "YouTube báo gọi quá nhanh; thử lại sau ít phút",
            >= 500 => "Máy chủ YouTube đang lỗi; hệ thống sẽ tự thử lại sau",
            _ => $"YouTube trả lỗi {httpStatus}",
        },
    };

    /// <summary>Link xem kênh / video trên YouTube.</summary>
    /// <summary>Chỉ nhận link <c>https://</c> tuyệt đối (ảnh bìa từ YouTube — TEST-301) để FE không gắn <c>javascript:</c> / <c>http:</c> vào <c>img</c>.</summary>
    public static bool IsHttpsUrl(string? s) =>
        Uri.TryCreate(s, UriKind.Absolute, out var u) && u.Scheme == Uri.UriSchemeHttps;

    /// <summary>Mức tăng tính trên số liệu cách đây ít nhất <see cref="GrowthWindowDays"/> ngày (TEST-301).</summary>
    public const int GrowthWindowDays = 7;
    /// <summary>Mốc so sánh cũ quá <see cref="GrowthWindowDays"/> + số ngày này (kênh lâu không đồng bộ) → không tính mức tăng.</summary>
    public const int GrowthBaselineSlackDays = 7;
    /// <summary>Biểu đồ tăng trưởng: số ngày mặc định / tối đa (<c>GET …/stats?days=</c>).</summary>
    public const int StatsDefaultDays = 90, StatsMaxDays = 730;

    /// <summary>
    /// Ngày làm mốc so sánh cho mức tăng 7 ngày (TEST-301). Số liệu hiện tại của kênh = dòng của ngày đồng bộ thành công cuối (<c>latest</c> = ngày
    /// lớn nhất). Mốc = ngày MUỘN NHẤT trong [latest − 14, latest − 7] có dữ liệu; không có (kênh mới, hoặc lâu không đồng bộ) → null.
    /// </summary>
    public static DateOnly? GrowthBaselineDate(IEnumerable<DateOnly> dates)
    {
        var all = dates.ToList();
        if (all.Count == 0) return null;
        var latest = all.Max();
        var from = latest.AddDays(-(GrowthWindowDays + GrowthBaselineSlackDays));
        var to = latest.AddDays(-GrowthWindowDays);
        var inRange = all.Where(d => d >= from && d <= to).ToList();
        return inRange.Count == 0 ? null : inRange.Max();
    }

    /// <summary>Mức tăng = hiện tại − mốc; thiếu một trong hai (chưa đủ dữ liệu / bị ẩn) → null. Có thể âm (huỷ đăng ký, xoá video).</summary>
    public static long? Growth(long? now, long? baseline) => now is { } n && baseline is { } b ? n - b : null;

    /// <summary>Số ngày của biểu đồ: thiếu / ≤ 0 → mặc định; quá tối đa → tối đa.</summary>
    public static int ClampStatsDays(int? days) => days is not > 0 ? StatsDefaultDays : Math.Min(days.Value, StatsMaxDays);

    public static string ChannelUrl(string channelId) => $"https://www.youtube.com/channel/{channelId}";
    public static string VideoUrl(string videoId) => $"https://www.youtube.com/watch?v={videoId}";

    /// <summary>Sắp xếp danh sách video: <c>newest</c> (mặc định) / <c>views</c>.</summary>
    public static bool IsValidSort(string? sort) => sort is null or "" or "newest" or "views";
}
