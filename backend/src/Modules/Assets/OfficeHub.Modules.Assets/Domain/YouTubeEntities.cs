namespace OfficeHub.Modules.Assets.Domain;

public sealed class SocialYouTubeChannel
{
    public Guid AccountId { get; set; }
    public string? Title { get; set; }
    public string? Handle { get; set; }
    public string? Description { get; set; }
    public string? ThumbnailUrl { get; set; }
    public string? BannerUrl { get; set; }
    public DateTimeOffset? PublishedAt { get; set; }
    public long? SubscriberCount { get; set; }
    public long? ViewCount { get; set; }
    public long? VideoCount { get; set; }
    public string? UploadsPlaylistId { get; set; }
    public DateTimeOffset? SyncedAt { get; set; }
    public DateTimeOffset? SyncAttemptedAt { get; set; }
    public string? SyncError { get; set; }
}

public sealed class SocialYouTubeChannelStat
{
    public Guid Id { get; set; } = Guid.CreateVersion7();
    public Guid AccountId { get; set; }
    public DateOnly Date { get; set; }
    public long? SubscriberCount { get; set; }
    public long? ViewCount { get; set; }
    public long? VideoCount { get; set; }
}

public sealed class SocialYouTubeVideo
{
    public Guid Id { get; set; } = Guid.CreateVersion7();
    public Guid AccountId { get; set; }
    public required string VideoId { get; set; }
    public required string Title { get; set; }
    public string? Description { get; set; }
    public string? ThumbnailUrl { get; set; }
    public DateTimeOffset PublishedAt { get; set; }
    public int? DurationSeconds { get; set; }
    public long? ViewCount { get; set; }
    public long? LikeCount { get; set; }
    public long? CommentCount { get; set; }
    public List<string> Tags { get; set; } = [];
    public DateTimeOffset SyncedAt { get; set; }
}
