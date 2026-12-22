using System.Text.Json.Serialization;

namespace OfficeHub.Modules.News.Domain;

[JsonConverter(typeof(JsonStringEnumConverter<PostAudience>))]
public enum PostAudience { Company, Departments, Custom, Private }

[JsonConverter(typeof(JsonStringEnumConverter<MediaKind>))]
public enum MediaKind { Image, Video, File }

[JsonConverter(typeof(JsonStringEnumConverter<TargetType>))]
public enum TargetType { Post, Comment }

[JsonConverter(typeof(JsonStringEnumConverter<TargetKind>))]
public enum TargetKind { Department, User }

[JsonConverter(typeof(JsonStringEnumConverter<ReactionType>))]
public enum ReactionType { Like, Love, Haha, Wow, Sad, Angry }

public sealed class Post
{
    public Guid Id { get; set; } = Guid.CreateVersion7();
    public long Seq { get; set; }
    public Guid AuthorUserId { get; set; }
    public required string AuthorName { get; set; }
    public string ContentHtml { get; set; } = "";
    public string PlainText { get; set; } = "";
    public PostAudience Audience { get; set; }
    public bool CommentsDisabled { get; set; }
    public bool SendEmail { get; set; }
    public DateTimeOffset? PinnedUntil { get; set; }
    public DateTimeOffset CreatedAt { get; set; }
    public DateTimeOffset? EditedAt { get; set; }
    public DateTimeOffset? HiddenAt { get; set; }
    public string? HiddenReason { get; set; }
    public Guid? HiddenByUserId { get; set; }
    public DateTimeOffset? DeletedAt { get; set; }
    public int ReactionCount { get; set; }
    public int CommentCount { get; set; }
    public DateTimeOffset? PublishAt { get; set; }
    public Guid? SharedPostId { get; set; }
    public List<PostTarget> Targets { get; set; } = [];
    public List<PostMedia> Media { get; set; } = [];
}

public sealed class PostView
{
    public Guid PostId { get; set; }
    public Guid UserId { get; set; }
    public DateTimeOffset ViewedAt { get; set; }
}

public sealed class PostTarget
{
    public Guid PostId { get; set; }
    public TargetKind Kind { get; set; }
    public Guid TargetId { get; set; }
}

public sealed class PostMedia
{
    public Guid Id { get; set; } = Guid.CreateVersion7();
    public Guid PostId { get; set; }
    public int Order { get; set; }
    public MediaKind Kind { get; set; }
    public required string FileKey { get; set; }
    public required string FileName { get; set; }
    public required string ContentType { get; set; }
    public long Size { get; set; }
}

public sealed class Comment
{
    public Guid Id { get; set; } = Guid.CreateVersion7();
    public long Seq { get; set; }
    public Guid PostId { get; set; }
    public Guid? ParentId { get; set; }
    public Guid AuthorUserId { get; set; }
    public required string AuthorName { get; set; }
    public string Text { get; set; } = "";
    public string? ImageKey { get; set; }
    public string? ImageName { get; set; }
    public string? ImageContentType { get; set; }
    public DateTimeOffset CreatedAt { get; set; }
    public DateTimeOffset? EditedAt { get; set; }
    public DateTimeOffset? HiddenAt { get; set; }
    public string? HiddenReason { get; set; }
    public Guid? HiddenByUserId { get; set; }
    public DateTimeOffset? DeletedAt { get; set; }
    public int ReactionCount { get; set; }
}

public sealed class Reaction
{
    public TargetType TargetType { get; set; }
    public Guid TargetId { get; set; }
    public Guid UserId { get; set; }
    public ReactionType Type { get; set; }
    public DateTimeOffset CreatedAt { get; set; }
}

public sealed class Mention
{
    public TargetType TargetType { get; set; }
    public Guid TargetId { get; set; }
    public Guid UserId { get; set; }
}

public sealed class FeedState
{
    public Guid UserId { get; set; }
    public long LastSeenSeq { get; set; }
    public DateTimeOffset UpdatedAt { get; set; }
}

public sealed class UploadTicket
{
    public Guid Id { get; set; } = Guid.CreateVersion7();
    public Guid UserId { get; set; }
    public MediaKind Kind { get; set; }
    public required string FileKey { get; set; }
    public required string FileName { get; set; }
    public required string ContentType { get; set; }
    public long Size { get; set; }
    public DateTimeOffset CreatedAt { get; set; }
}
