namespace OfficeHub.Modules.Assets.Domain;

/// <summary>
/// Số liệu công khai của một kênh YouTube (TEST-297) — 1-1 với <see cref="SocialAccount"/> (<c>Platform = YouTube</c>, khoá = <see cref="AccountId"/>).
/// Chưa đồng bộ lần nào (chưa có khoá YouTube, lỗi ngay lần đầu) → chưa có dòng, hoặc dòng chỉ có <see cref="SyncError"/>.
/// Lỗi đồng bộ giữ nguyên số liệu cũ, chỉ ghi <see cref="SyncError"/>.
/// </summary>
public sealed class SocialYouTubeChannel
{
    public Guid AccountId { get; set; }
    /// <summary>Tên kênh trên YouTube (khác tên gọi nội bộ <see cref="SocialAccount.Name"/>).</summary>
    public string? Title { get; set; }
    /// <summary>Handle dạng <c>@tenkenh</c>.</summary>
    public string? Handle { get; set; }
    public string? Description { get; set; }
    public string? ThumbnailUrl { get; set; }
    /// <summary>Ngày tạo kênh trên YouTube (UTC).</summary>
    public DateTimeOffset? PublishedAt { get; set; }
    /// <summary>null = kênh ẩn số người đăng ký.</summary>
    public long? SubscriberCount { get; set; }
    public long? ViewCount { get; set; }
    public long? VideoCount { get; set; }
    /// <summary>Playlist "uploads" của kênh — nguồn danh sách video (playlistItems.list, không dùng search.list).</summary>
    public string? UploadsPlaylistId { get; set; }
    /// <summary>Lần đồng bộ thành công gần nhất; null = chưa thành công lần nào.</summary>
    public DateTimeOffset? SyncedAt { get; set; }
    /// <summary>Lần thử đồng bộ gần nhất (thành công hay lỗi) — chặn bấm dồn.</summary>
    public DateTimeOffset? SyncAttemptedAt { get; set; }
    /// <summary>Lỗi lần đồng bộ gần nhất; null = lần gần nhất thành công.</summary>
    public string? SyncError { get; set; }
}

/// <summary>Video công khai của kênh (tối đa <see cref="YouTubeRules.MaxVideos"/> video mới nhất). Duy nhất theo <c>(AccountId, VideoId)</c>.</summary>
public sealed class SocialYouTubeVideo
{
    public Guid Id { get; set; } = Guid.CreateVersion7();
    public Guid AccountId { get; set; }
    /// <summary>ID video trên YouTube (11 ký tự).</summary>
    public required string VideoId { get; set; }
    public required string Title { get; set; }
    public string? Description { get; set; }
    public string? ThumbnailUrl { get; set; }
    public DateTimeOffset PublishedAt { get; set; }
    /// <summary>Thời lượng (giây); null = không đọc được (vd đang phát trực tiếp).</summary>
    public int? DurationSeconds { get; set; }
    public long? ViewCount { get; set; }
    /// <summary>null = kênh ẩn lượt thích.</summary>
    public long? LikeCount { get; set; }
    /// <summary>null = video tắt bình luận.</summary>
    public long? CommentCount { get; set; }
    /// <summary>Thẻ của video (cột <c>text[]</c>).</summary>
    public List<string> Tags { get; set; } = [];
    public DateTimeOffset SyncedAt { get; set; }
}
