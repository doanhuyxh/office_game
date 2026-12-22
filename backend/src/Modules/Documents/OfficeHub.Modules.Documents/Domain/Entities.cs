using System.Text.Json.Serialization;
using OfficeHub.BuildingBlocks.Auditing;

namespace OfficeHub.Modules.Documents.Domain;

[JsonConverter(typeof(JsonStringEnumConverter<SpaceKind>))]
public enum SpaceKind { Company = 0, Department = 1, Project = 2 }

[JsonConverter(typeof(JsonStringEnumConverter<AssetKind>))]
public enum AssetKind { Document = 0, Image = 1, Video = 2, Audio = 3, Archive = 4, Other = 5 }

[JsonConverter(typeof(JsonStringEnumConverter<Classification>))]
public enum Classification { Internal = 0, Restricted = 1, Confidential = 2 }

[JsonConverter(typeof(JsonStringEnumConverter<AssetStatus>))]
public enum AssetStatus { Draft = 0, PendingApproval = 1, Published = 2, Archived = 3, Destroyed = 4 }

[JsonConverter(typeof(JsonStringEnumConverter<ProjectStatus>))]
public enum ProjectStatus { Active = 0, Closed = 1 }
[JsonConverter(typeof(JsonStringEnumConverter<ProjectRole>))]
public enum ProjectRole { Member = 0, Manager = 1 }
[JsonConverter(typeof(JsonStringEnumConverter<AccessAction>))]
public enum AccessAction { View = 0, Download = 1 }

[Audited]
public sealed class Project
{
    public Guid Id { get; set; } = Guid.CreateVersion7();
    public required string Code { get; set; }
    public required string Name { get; set; }
    public string? Description { get; set; }
    public ProjectStatus Status { get; set; }
    public Guid? DepartmentId { get; set; }
    public DateTimeOffset CreatedAt { get; set; }
    public string? CreatedByName { get; set; }
    public DateTimeOffset? UpdatedAt { get; set; }
    public DateTimeOffset? DeletedAt { get; set; }
    public List<ProjectMember> Members { get; set; } = [];
}

public sealed class ProjectMember
{
    public Guid ProjectId { get; set; }
    public Guid EmployeeId { get; set; }
    public ProjectRole Role { get; set; }
    public DateTimeOffset AddedAt { get; set; }
}

public sealed class Folder
{
    public Guid Id { get; set; } = Guid.CreateVersion7();
    public SpaceKind SpaceKind { get; set; }
    public Guid? SpaceId { get; set; }
    public Guid? ParentId { get; set; }
    public required string Name { get; set; }
    public Guid? CreatedByUserId { get; set; }
    public DateTimeOffset CreatedAt { get; set; }
}

[Audited]
public sealed class DocType
{
    public Guid Id { get; set; } = Guid.CreateVersion7();
    public required string Code { get; set; }
    public required string Name { get; set; }
    public int? RetentionYears { get; set; }
    public int SortOrder { get; set; }
    public bool IsActive { get; set; } = true;
}

[Audited]
public sealed class Asset
{
    public Guid Id { get; set; } = Guid.CreateVersion7();
    public required string Code { get; set; }
    public required string Title { get; set; }
    public string? Description { get; set; }
    public List<string> Tags { get; set; } = [];
    public SpaceKind SpaceKind { get; set; }
    public Guid? SpaceId { get; set; }
    public Guid? FolderId { get; set; }
    public Guid DocTypeId { get; set; }
    public AssetKind Kind { get; set; }
    public Classification Classification { get; set; }
    public AssetStatus Status { get; set; }
    public int CurrentVersion { get; set; }
    public long TotalSize { get; set; }
    public Guid? CustodianEmployeeId { get; set; }
    public string? CustodianName { get; set; }
    public Guid? CreatedByUserId { get; set; }
    public Guid? CreatedByEmployeeId { get; set; }
    public string? CreatedByName { get; set; }
    public DateTimeOffset CreatedAt { get; set; }
    public DateTimeOffset? UpdatedAt { get; set; }

    public string? DocumentNumber { get; set; }
    public DateTimeOffset? PublishedAt { get; set; }
    public Guid? ApprovalRequestId { get; set; }
    public Guid? SubmittedByEmployeeId { get; set; }
    public string? RejectReason { get; set; }
    public bool AutoPublished { get; set; }

    public DateOnly? RetentionUntil { get; set; }
    public DateTimeOffset? RetentionNotifiedAt { get; set; }
    public DateTimeOffset? DestroyedAt { get; set; }
    public string? DestroyReason { get; set; }
    public string? DestroyedByName { get; set; }

    public DateTimeOffset? DeletedAt { get; set; }
    public string? DeletedByName { get; set; }

    public List<AssetVersion> Versions { get; set; } = [];
}

public sealed class AssetVersion
{
    public Guid Id { get; set; } = Guid.CreateVersion7();
    public Guid AssetId { get; set; }
    public int Number { get; set; }
    public string? FileKey { get; set; }
    public required string FileName { get; set; }
    public required string ContentType { get; set; }
    public long Size { get; set; }
    public string? Note { get; set; }
    public Guid? UploadedByUserId { get; set; }
    public string? UploadedByName { get; set; }
    public DateTimeOffset UploadedAt { get; set; }
}

public sealed class AccessLog
{
    public Guid Id { get; set; } = Guid.CreateVersion7();
    public Guid AssetId { get; set; }
    public int VersionNumber { get; set; }
    public Guid? UserId { get; set; }
    public string? UserName { get; set; }
    public AccessAction Action { get; set; }
    public DateTimeOffset At { get; set; }
    public string? Ip { get; set; }
}

public sealed class UploadTicket
{
    public Guid Id { get; set; } = Guid.CreateVersion7();
    public required string FileKey { get; set; }
    public required string FileName { get; set; }
    public required string ContentType { get; set; }
    public long Size { get; set; }
    public Guid UserId { get; set; }
    public DateTimeOffset CreatedAt { get; set; }
}

public sealed class Sequence
{
    public required string Scope { get; set; }
    public int Value { get; set; }
}

[Audited]
public sealed class DocumentSettings
{
    public const int SingletonId = 1;
    public int Id { get; set; } = SingletonId;
    public bool RequirePublishApproval { get; set; }
    public DateTimeOffset UpdatedAt { get; set; }
    public string? UpdatedByName { get; set; }
}
