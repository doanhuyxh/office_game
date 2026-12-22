using OfficeHub.Modules.Assets.Domain;

namespace OfficeHub.Modules.Assets.Features;

public sealed record YouTubeChannelDto(Guid Id, string Name, string ChannelId, string? Title, string? Handle, string? ThumbnailUrl,
    long? SubscriberCount, long? ViewCount, long? VideoCount, Guid? OwnerDepartmentId, string? OwnerDepartmentName, SocialAccountStatus Status,
    Guid? HolderEmployeeId, string? HolderName, string? HolderCode, DateTimeOffset? SyncedAt, string? SyncError, string? BannerUrl,
    long? SubscriberGrowth7d, long? ViewGrowth7d, long? VideoGrowth7d);

public sealed record YouTubeChannelStatDto(DateOnly Date, long? SubscriberCount, long? ViewCount, long? VideoCount);

public sealed record YouTubeChannelListDto(bool ApiKeyConfigured, IReadOnlyList<YouTubeChannelDto> Items);

public sealed record YouTubeChannelDetailDto(YouTubeChannelDto Channel, string? Description, DateTimeOffset? PublishedAt, string? LoginHint, string? Note,
    string Url, DateTimeOffset? SyncAttemptedAt, bool Syncing, bool ApiKeyConfigured, bool CanManage, bool CanSync, DateTimeOffset? HolderSince,
    DateTimeOffset CreatedAt, IReadOnlyList<SocialAssignmentDto> History);

public sealed record YouTubeVideoDto(string VideoId, string Title, string? ThumbnailUrl, DateTimeOffset PublishedAt, int? DurationSeconds,
    long? ViewCount, long? LikeCount, long? CommentCount);

public sealed record YouTubeVideoDetailDto(YouTubeVideoDto Video, string? Description, IReadOnlyList<string> Tags, string Url, DateTimeOffset SyncedAt,
    string? ChannelTitle);

public sealed record YouTubeChannelRequest(string? Channel, string? Name, string? LoginHint, Guid? OwnerDepartmentId, string? Note);
