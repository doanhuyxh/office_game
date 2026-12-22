using System.Text.Json.Serialization;
using OfficeHub.BuildingBlocks.Auditing;

namespace OfficeHub.Modules.Assets.Domain;

[JsonConverter(typeof(JsonStringEnumConverter<SocialPlatform>))]
public enum SocialPlatform { Facebook = 0, YouTube = 1 }

[JsonConverter(typeof(JsonStringEnumConverter<SocialAccountStatus>))]
public enum SocialAccountStatus { Active = 0, Disabled = 1 }

[JsonConverter(typeof(JsonStringEnumConverter<SocialTokenStatus>))]
public enum SocialTokenStatus { None = 0, Valid = 1, Invalid = 2 }

[JsonConverter(typeof(JsonStringEnumConverter<SocialMediaKind>))]
public enum SocialMediaKind { Image = 0, Video = 1 }

[JsonConverter(typeof(JsonStringEnumConverter<SocialTargetStatus>))]
public enum SocialTargetStatus { Pending = 0, Publishing = 1, Published = 2, Failed = 3, Cancelled = 4 }

[JsonConverter(typeof(JsonStringEnumConverter<SocialPostStatus>))]
public enum SocialPostStatus { Scheduled = 0, Publishing = 1, Published = 2, PartiallyFailed = 3, Failed = 4, Cancelled = 5 }

[Audited]
public sealed class SocialAccount
{
    public Guid Id { get; set; } = Guid.CreateVersion7();
    public SocialPlatform Platform { get; set; }
    public required string Name { get; set; }
    public string? ExternalId { get; set; }
    public string? LoginHint { get; set; }
    public Guid? OwnerDepartmentId { get; set; }
    public SocialAccountStatus Status { get; set; }
    public Guid? HolderEmployeeId { get; set; }
    public string? Note { get; set; }
    public string? TokenEncrypted { get; set; }
    public SocialTokenStatus TokenStatus { get; set; }
    public string? TokenError { get; set; }
    [AuditIgnore]
    public DateTimeOffset? TokenCheckedAt { get; set; }
    public string? TokenOwnerName { get; set; }
    public string? TokenPermissions { get; set; }
    public string? TokenPermissionsError { get; set; }
    [AuditIgnore]
    public DateTimeOffset? PagesSyncedAt { get; set; }
    public DateTimeOffset CreatedAt { get; set; }
    public DateTimeOffset? UpdatedAt { get; set; }
}

public sealed class SocialAccountAssignment
{
    public Guid Id { get; set; } = Guid.CreateVersion7();
    public Guid AccountId { get; set; }
    public Guid EmployeeId { get; set; }
    public DateTimeOffset AssignedAt { get; set; }
    public string? AssignedByName { get; set; }
    public string? AssignNote { get; set; }
    public DateTimeOffset? ReturnedAt { get; set; }
    public string? ReturnedByName { get; set; }
    public string? ReturnNote { get; set; }
}

public sealed class SocialPage
{
    public Guid Id { get; set; } = Guid.CreateVersion7();
    public Guid AccountId { get; set; }
    public required string ExternalId { get; set; }
    public required string Name { get; set; }
    public string? Category { get; set; }
    public string? Link { get; set; }
    public string? PictureUrl { get; set; }
    public string? TokenEncrypted { get; set; }
    public bool IsActive { get; set; } = true;
    public DateTimeOffset SyncedAt { get; set; }
    public DateTimeOffset? PostsSyncedAt { get; set; }
    public string? PostsSyncError { get; set; }
}

// PictureUrl là link CDN Facebook, có thể hết hạn
public sealed class SocialPagePost
{
    public Guid Id { get; set; } = Guid.CreateVersion7();
    public Guid PageId { get; set; }
    public required string ExternalPostId { get; set; }
    public string? Message { get; set; }
    public DateTimeOffset CreatedTime { get; set; }
    public string? Permalink { get; set; }
    public string? PictureUrl { get; set; }
    public string? StatusType { get; set; }
    public int ReactionCount { get; set; }
    public int CommentCount { get; set; }
    public int ShareCount { get; set; }
    public DateTimeOffset SyncedAt { get; set; }
    public Guid? PostTargetId { get; set; }
    public bool IsHidden { get; set; }
    public DateTimeOffset? HiddenAt { get; set; }
    public string? HiddenByName { get; set; }
    public DateTimeOffset? DeletedAt { get; set; }
    public string? DeletedByName { get; set; }
}

public sealed class SocialPost
{
    public Guid Id { get; set; } = Guid.CreateVersion7();
    public required string Message { get; set; }
    public string? Link { get; set; }
    public DateTimeOffset? ScheduledAt { get; set; }
    public DateTimeOffset CreatedAt { get; set; }
    public Guid AuthorUserId { get; set; }
    public Guid? AuthorEmployeeId { get; set; }
    public required string AuthorName { get; set; }
    public DateTimeOffset? EditedAt { get; set; }
    public string? EditedByName { get; set; }
    public DateTimeOffset? DeletedAt { get; set; }
    public string? DeletedByName { get; set; }
    public List<SocialPostTarget> Targets { get; set; } = [];
}

public sealed class SocialPostTarget
{
    public Guid Id { get; set; } = Guid.CreateVersion7();
    public Guid PostId { get; set; }
    public Guid PageId { get; set; }
    public SocialTargetStatus Status { get; set; }
    public DateTimeOffset DueAt { get; set; }
    public int Attempts { get; set; }
    public DateTimeOffset? StartedAt { get; set; }
    public DateTimeOffset? PublishedAt { get; set; }
    public string? ExternalPostId { get; set; }
    public string? Permalink { get; set; }
    public string? Error { get; set; }
    public DateTimeOffset? CancelledAt { get; set; }
    public string? CancelledByName { get; set; }
}

public sealed class SocialMedia
{
    public Guid Id { get; set; } = Guid.CreateVersion7();
    public Guid? PostId { get; set; }
    public SocialMediaKind Kind { get; set; }
    public int SortOrder { get; set; }
    public required string FileName { get; set; }
    public required string ContentType { get; set; }
    public long Size { get; set; }
    public required string FileKey { get; set; }
    public bool Ready { get; set; }
    public DateTimeOffset CreatedAt { get; set; }
    public Guid CreatedByUserId { get; set; }
}

public sealed class SocialCommentReply
{
    public Guid Id { get; set; } = Guid.CreateVersion7();
    public Guid PagePostId { get; set; }
    public required string FacebookCommentId { get; set; }
    public required string ReplyFacebookId { get; set; }
    public required string Message { get; set; }
    public Guid ByUserId { get; set; }
    public required string ByName { get; set; }
    public DateTimeOffset CreatedAt { get; set; }
}
