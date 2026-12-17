using OfficeHub.Modules.Assets.Domain;

namespace OfficeHub.Modules.Assets.Features;

// Kênh YouTube (TEST-297) — /api/assets/social/youtube. Khoá YouTube không bao giờ có trong DTO, chỉ cờ ApiKeyConfigured.

/// <summary>
/// Một kênh: tên gọi nội bộ + số liệu YouTube (null = chưa đồng bộ / bị ẩn) + người giữ + lần đồng bộ. TEST-301: ảnh bìa + mức tăng 7 ngày
/// (<c>…Growth7d</c>, null = chưa đủ lịch sử; có thể âm) — <see cref="Domain.YouTubeRules.GrowthBaselineDate"/>.
/// </summary>
public sealed record YouTubeChannelDto(Guid Id, string Name, string ChannelId, string? Title, string? Handle, string? ThumbnailUrl,
    long? SubscriberCount, long? ViewCount, long? VideoCount, Guid? OwnerDepartmentId, string? OwnerDepartmentName, SocialAccountStatus Status,
    Guid? HolderEmployeeId, string? HolderName, string? HolderCode, DateTimeOffset? SyncedAt, string? SyncError, string? BannerUrl,
    long? SubscriberGrowth7d, long? ViewGrowth7d, long? VideoGrowth7d);

/// <summary>Một ngày của biểu đồ tăng trưởng (TEST-301): số liệu lần đồng bộ thành công cuối của ngày (giờ VN). null = bị ẩn.</summary>
public sealed record YouTubeChannelStatDto(DateOnly Date, long? SubscriberCount, long? ViewCount, long? VideoCount);

/// <summary>Danh sách kênh (HR: mọi kênh; người khác: kênh mình giữ — TEST-300) + cờ đã cấu hình khoá YouTube trên máy chủ chưa.</summary>
public sealed record YouTubeChannelListDto(bool ApiKeyConfigured, IReadOnlyList<YouTubeChannelDto> Items);

/// <summary>
/// Chi tiết kênh (HR + người giữ). <c>CanManage</c> = HR (sửa, bàn giao, ngừng dùng; <c>Note</c> + <c>History</c> chỉ trả cho HR).
/// <c>CanSync</c> = có khoá + kênh đang dùng; <c>Syncing</c> = đang đồng bộ.
/// </summary>
public sealed record YouTubeChannelDetailDto(YouTubeChannelDto Channel, string? Description, DateTimeOffset? PublishedAt, string? LoginHint, string? Note,
    string Url, DateTimeOffset? SyncAttemptedAt, bool Syncing, bool ApiKeyConfigured, bool CanManage, bool CanSync, DateTimeOffset? HolderSince,
    DateTimeOffset CreatedAt, IReadOnlyList<SocialAssignmentDto> History);

/// <summary>Một dòng video (danh sách). Số đếm null = bị ẩn (thích) / tắt (bình luận).</summary>
public sealed record YouTubeVideoDto(string VideoId, string Title, string? ThumbnailUrl, DateTimeOffset PublishedAt, int? DurationSeconds,
    long? ViewCount, long? LikeCount, long? CommentCount);

/// <summary>Chi tiết video: thêm mô tả (chữ thuần), thẻ, link YouTube, giờ cập nhật số liệu, tên kênh trên YouTube.</summary>
public sealed record YouTubeVideoDetailDto(YouTubeVideoDto Video, string? Description, IReadOnlyList<string> Tags, string Url, DateTimeOffset SyncedAt,
    string? ChannelTitle);

/// <summary>Thêm / sửa kênh. <c>Channel</c> = link kênh, <c>@handle</c> hoặc ID <c>UC…</c> (chưa có khoá → chỉ ID).</summary>
public sealed record YouTubeChannelRequest(string? Channel, string? Name, string? LoginHint, Guid? OwnerDepartmentId, string? Note);
