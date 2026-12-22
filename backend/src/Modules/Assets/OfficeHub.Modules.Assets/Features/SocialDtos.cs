using OfficeHub.Modules.Assets.Domain;

namespace OfficeHub.Modules.Assets.Features;

public sealed record SocialAccountDto(Guid Id, SocialPlatform Platform, string Name, string? ExternalId, string? LoginHint, Guid? OwnerDepartmentId,
    string? OwnerDepartmentName, SocialAccountStatus Status, Guid? HolderEmployeeId, string? HolderName, string? HolderCode, string? Note,
    bool HasToken, SocialTokenStatus TokenStatus, string? TokenError, DateTimeOffset? TokenCheckedAt, string? TokenOwnerName,
    DateTimeOffset? PagesSyncedAt, int PageCount, DateTimeOffset CreatedAt, IReadOnlyList<SocialPermissionDto>? TokenPermissions,
    string? TokenPermissionsError, IReadOnlyList<SocialMissingPermissionDto> MissingPermissions);

public sealed record SocialPermissionDto(string Permission, string Status, bool Required);

public sealed record SocialMissingPermissionDto(string Permission, string Impact);

public sealed record SocialPageDto(Guid Id, Guid AccountId, string AccountName, string ExternalId, string Name, string? Category, string? Link,
    string? PictureUrl, bool IsActive, bool CanPost, DateTimeOffset SyncedAt);

public sealed record SocialAssignmentDto(Guid Id, Guid EmployeeId, string EmployeeName, string EmployeeCode, DateTimeOffset AssignedAt,
    string? AssignedByName, string? AssignNote, DateTimeOffset? ReturnedAt, string? ReturnedByName, string? ReturnNote);

public sealed record SocialAccountDetailDto(SocialAccountDto Account, IReadOnlyList<SocialPageDto> Pages, IReadOnlyList<SocialAssignmentDto> History);

public sealed record SocialAccountRequest(string? Name, string? ExternalId, string? LoginHint, Guid? OwnerDepartmentId, string? Note, string? Token = null);
public sealed record SocialTokenRequest(string? Token);
public sealed record SocialStatusRequest(SocialAccountStatus Status);

public sealed record SocialMediaUploadRequest(string? FileName, long Size);
public sealed record SocialMediaUploadDto(Guid Id, string UploadUrl, string ContentType, SocialMediaKind Kind, DateTimeOffset ExpiresAt);
public sealed record SocialMediaDto(Guid Id, SocialMediaKind Kind, string FileName, string ContentType, long Size);

public sealed record SocialPostRequest(string? Message, string? Link, IReadOnlyList<Guid>? PageIds, IReadOnlyList<Guid>? MediaIds, DateTimeOffset? ScheduledAt);

public sealed record SocialTargetDto(Guid Id, Guid PageId, string PageName, string? PagePictureUrl, SocialTargetStatus Status, DateTimeOffset DueAt,
    int Attempts, DateTimeOffset? PublishedAt, string? Permalink, string? Error, DateTimeOffset? CancelledAt, string? CancelledByName, bool CanRetry,
    DateTimeOffset? DeletedOnFacebookAt = null);

public sealed record SocialPostDto(Guid Id, string Message, string? Link, DateTimeOffset? ScheduledAt, DateTimeOffset CreatedAt, string AuthorName,
    SocialPostStatus Status, IReadOnlyList<SocialTargetDto> Targets, IReadOnlyList<SocialMediaDto> Media, bool CanCancel, bool CanEdit = false,
    DateTimeOffset? EditedAt = null, string? EditedByName = null, bool CanDelete = false, DateTimeOffset? DeletedAt = null, string? DeletedByName = null);

public sealed record SocialCancelResultDto(SocialPostDto Post, int Cancelled, int Publishing);

public sealed record SocialPostCountsDto(int DeletedCount);

public sealed record HeldSocialDto(Guid Id, SocialPlatform Platform, string Name, string? ExternalId, string? LoginHint, int PageCount, DateTimeOffset AssignedAt,
    string? Handle = null, long? VideoCount = null, string? ThumbnailUrl = null);

public sealed record SocialPageDetailDto(SocialPageDto Page, SocialAccountStatus AccountStatus, SocialTokenStatus AccountTokenStatus, string? HolderName,
    DateTimeOffset? PostsSyncedAt, string? PostsSyncError, bool PostsSyncing, int PostCount, bool CanSync, int DeletedCount = 0);

public sealed record SocialPagePostDto(Guid Id, string ExternalPostId, string? Message, DateTimeOffset CreatedTime, string? Permalink, string? PictureUrl,
    string? StatusType, int ReactionCount, int CommentCount, int ShareCount, DateTimeOffset SyncedAt, bool FromOfficeHub, Guid? PostId,
    bool IsHidden = false, DateTimeOffset? HiddenAt = null, string? HiddenByName = null, DateTimeOffset? DeletedAt = null, string? DeletedByName = null,
    bool CanModerate = false);

public sealed record SocialCommentDto(string Id, string? Message, string? FromId, string? FromName, string? FromPictureUrl, bool FromPage,
    DateTimeOffset CreatedTime, int LikeCount, int ReplyCount, string? AttachmentType, string? AttachmentImageUrl, string? AttachmentUrl,
    string? RepliedByName, DateTimeOffset? RepliedAt);

public sealed record SocialCommentListDto(IReadOnlyList<SocialCommentDto> Items, string? After, bool CanReply, string? ReplyBlockedReason);

public sealed record SocialCommentReplyRequest(string? Message);

public sealed record SocialCommentReplyResultDto(SocialCommentDto Reply, bool Duplicate);
