using System.Text.Json.Serialization;
using OfficeHub.BuildingBlocks.Auditing;
using OfficeHub.Modules.Projects.Contracts;

namespace OfficeHub.Modules.Projects.Domain;

[JsonConverter(typeof(JsonStringEnumConverter<ProjectStatus>))]
public enum ProjectStatus { Active = 0, Closed = 1 }

[JsonConverter(typeof(JsonStringEnumConverter<ProjectKind>))]
public enum ProjectKind { Internal = 0, Client = 1 }

[JsonConverter(typeof(JsonStringEnumConverter<MilestoneStatus>))]
public enum MilestoneStatus { Open = 0, Accepted = 1 }

[JsonConverter(typeof(JsonStringEnumConverter<ChangeRequestStatus>))]
public enum ChangeRequestStatus { Draft = 0, Sent = 1, Approved = 2, Rejected = 3, Cancelled = 4 }

[Audited]
public sealed class Project
{
    public Guid Id { get; set; } = Guid.CreateVersion7();
    public required string Code { get; set; }
    public required string Name { get; set; }
    public string? Description { get; set; }
    public ProjectKind Kind { get; set; }
    public ProjectStatus Status { get; set; }
    public Guid? BusinessLineId { get; set; }
    public DateOnly? StartOn { get; set; }
    public DateOnly? EndOn { get; set; }
    public DateOnly? ClosedOn { get; set; }
    public decimal? BudgetManDays { get; set; }
    public bool Sequential { get; set; }
    public string? WorkGuide { get; set; }
    public DateTimeOffset CreatedAt { get; set; }
    public string? CreatedByName { get; set; }
    public DateTimeOffset? UpdatedAt { get; set; }
    public List<ProjectMember> Members { get; set; } = [];
    public List<ProjectDepartment> Departments { get; set; } = [];
}

[Audited]
public sealed class ProjectDepartment
{
    public Guid ProjectId { get; set; }
    public Guid DepartmentId { get; set; }
    public bool IsLead { get; set; }
    public DateTimeOffset CreatedAt { get; set; }
}

public sealed class ProjectMember
{
    public Guid ProjectId { get; set; }
    public Guid EmployeeId { get; set; }
    public ProjectMemberRole Role { get; set; }
    public DateTimeOffset AddedAt { get; set; }
}

public sealed class ProjectContract
{
    public Guid ProjectId { get; set; }
    public Guid ContractId { get; set; }
    public DateTimeOffset LinkedAt { get; set; }
}

public sealed class Allocation
{
    public Guid ProjectId { get; set; }
    public Guid EmployeeId { get; set; }
    public DateOnly Month { get; set; }
    public decimal Percent { get; set; }
}

[Audited]
public sealed class AgentSettings
{
    public const int SingletonId = 1;
    public int Id { get; set; } = SingletonId;
    public int MaxBotTasksPerDay { get; set; }
    public int MaxBotStreak { get; set; }
    public DateTimeOffset UpdatedAt { get; set; }
    public string? UpdatedByName { get; set; }
}

public sealed class AllocationFreeze
{
    public DateOnly Month { get; set; }
    public DateTimeOffset FrozenAt { get; set; }
}

[Audited]
public sealed class Milestone
{
    public Guid Id { get; set; } = Guid.CreateVersion7();
    public Guid ProjectId { get; set; }
    public int Order { get; set; }
    public required string Title { get; set; }
    public DateOnly? DueOn { get; set; }
    public MilestoneStatus Status { get; set; }
    public Guid? InstallmentId { get; set; }
    public DateOnly? AcceptedOn { get; set; }
    public string? AcceptedByName { get; set; }
    public string? Note { get; set; }
    public DateOnly? InstallmentDueBefore { get; set; }
    public DateTimeOffset? UnacceptedAt { get; set; }
    public string? UnacceptedByName { get; set; }
    public string? UnacceptReason { get; set; }
}

public sealed class MilestoneAttachment
{
    public Guid Id { get; set; } = Guid.CreateVersion7();
    public Guid MilestoneId { get; set; }
    public required string FileKey { get; set; }
    public required string FileName { get; set; }
    public required string ContentType { get; set; }
    public long Size { get; set; }
    public bool IsImage { get; set; }
    public string UploadedByName { get; set; } = "";
    public DateTimeOffset UploadedAt { get; set; }
}

public sealed class MilestoneUploadTicket
{
    public Guid Id { get; set; } = Guid.CreateVersion7();
    public Guid MilestoneId { get; set; }
    public Guid UserId { get; set; }
    public required string FileKey { get; set; }
    public required string FileName { get; set; }
    public required string ContentType { get; set; }
    public long Size { get; set; }
    public DateTimeOffset CreatedAt { get; set; }
}

public sealed class TaskItem
{
    public Guid Id { get; set; } = Guid.CreateVersion7();
    public Guid ProjectId { get; set; }
    public int Number { get; set; }
    public required string Title { get; set; }
    public string? Description { get; set; }
    public List<string> MediaLinks { get; set; } = [];
    public Guid ColumnId { get; set; }
    public double Rank { get; set; }
    public Guid? AssigneeEmployeeId { get; set; }
    public Guid? MilestoneId { get; set; }
    public DateOnly? DueOn { get; set; }
    public decimal? EstimateDays { get; set; }
    public DateTimeOffset CreatedAt { get; set; }
    public string CreatedByName { get; set; } = "";
    public bool CreatedByBot { get; set; }
    public DateTimeOffset? CompletedAt { get; set; }
    public DateTimeOffset? DueRemindedAt { get; set; }
}

public sealed class TaskColumn
{
    public Guid Id { get; set; } = Guid.CreateVersion7();
    public Guid ProjectId { get; set; }
    public required string Name { get; set; }
    public int Position { get; set; }
    public string Color { get; set; } = TaskColumnRules.DefaultColor;
    public bool IsDone { get; set; }
    public bool ApproverOnly { get; set; }
    public bool WakeFollowers { get; set; }
    public List<Guid> WakeBotIds { get; set; } = [];
    public string? Guide { get; set; }
    public bool UnblocksDependents { get; set; }
}

[JsonConverter(typeof(JsonStringEnumConverter<TaskActivityKind>))]
public enum TaskActivityKind { Created = 0, Moved = 1, Assigned = 2, DueChanged = 3, Edited = 4, Depends = 5, CommentDeleted = 6, Follow = 7, Unfollow = 8, Reviewer = 9,
    StreakBlocked = 10 }

public sealed class TaskActivity
{
    public Guid Id { get; set; } = Guid.CreateVersion7();
    public Guid TaskId { get; set; }
    public TaskActivityKind Kind { get; set; }
    public string? From { get; set; }
    public string? To { get; set; }
    public string? Note { get; set; }
    public Guid? ActorEmployeeId { get; set; }
    public string ActorName { get; set; } = "";
    public bool ByBot { get; set; }
    public DateTimeOffset At { get; set; }
}

[Audited]
public sealed class ChangeRequest
{
    public Guid Id { get; set; } = Guid.CreateVersion7();
    public Guid ProjectId { get; set; }
    public int Number { get; set; }
    public required string Title { get; set; }
    public string? Description { get; set; }
    public decimal? EstimateManDays { get; set; }
    public bool Billable { get; set; }
    public ChangeRequestStatus Status { get; set; }
    public DateOnly? SentOn { get; set; }
    public DateOnly? DecidedOn { get; set; }
    public string? DecidedByName { get; set; }
    public string? DecisionNote { get; set; }
    public decimal? BudgetAddedManDays { get; set; }
    public DateTimeOffset CreatedAt { get; set; }
    public string CreatedByName { get; set; } = "";
    public DateTimeOffset? UpdatedAt { get; set; }
}

public sealed class TaskComment
{
    public Guid Id { get; set; } = Guid.CreateVersion7();
    public Guid TaskId { get; set; }
    public required string Content { get; set; }
    public Guid? AuthorEmployeeId { get; set; }
    public string AuthorName { get; set; } = "";
    public bool ByBot { get; set; }
    public DateTimeOffset CreatedAt { get; set; }
    public List<CommentAttachment> Attachments { get; set; } = [];
    public Guid? UploadLinkId { get; set; }
    public string? ClientIp { get; set; }
    public string? UserAgent { get; set; }
}

public sealed class CommentAttachment
{
    public Guid Id { get; set; } = Guid.CreateVersion7();
    public Guid CommentId { get; set; }
    public required string FileKey { get; set; }
    public required string FileName { get; set; }
    public required string ContentType { get; set; }
    public long Size { get; set; }
    public bool IsImage { get; set; }
}

public sealed class CommentUploadTicket
{
    public Guid Id { get; set; } = Guid.CreateVersion7();
    public Guid TaskId { get; set; }
    public Guid UserId { get; set; }
    public bool ByBot { get; set; }
    public required string FileKey { get; set; }
    public required string FileName { get; set; }
    public required string ContentType { get; set; }
    public long Size { get; set; }
    public DateTimeOffset CreatedAt { get; set; }
    public Guid? UploadLinkId { get; set; }
}

public sealed class CommentUploadLink
{
    public Guid Id { get; set; } = Guid.CreateVersion7();
    public Guid TaskId { get; set; }
    public Guid UserId { get; set; }
    public required string TokenHash { get; set; }
    public DateTimeOffset ExpiresAt { get; set; }
    public DateTimeOffset? RevokedAt { get; set; }
    public DateTimeOffset CreatedAt { get; set; }
    public int FileCount { get; set; }
}

public sealed class TaskDependency
{
    public Guid TaskId { get; set; }
    public Guid DependsOnId { get; set; }
    public DateTimeOffset CreatedAt { get; set; }
}

public sealed class TaskFollower
{
    public Guid TaskId { get; set; }
    public Guid EmployeeId { get; set; }
    public DateTimeOffset CreatedAt { get; set; }
}

public sealed class WikiPage
{
    public Guid Id { get; set; } = Guid.CreateVersion7();
    public Guid ProjectId { get; set; }
    public Guid? ParentId { get; set; }
    public required string Title { get; set; }
    public string? Summary { get; set; }
    public string Content { get; set; } = "";
    public int Version { get; set; }
    public int Position { get; set; }
    public bool Locked { get; set; }
    public string? LockedByName { get; set; }
    public DateTimeOffset? LockedAt { get; set; }
    public DateTimeOffset CreatedAt { get; set; }
    public Guid? CreatedByEmployeeId { get; set; }
    public string CreatedByName { get; set; } = "";
    public bool CreatedByBot { get; set; }
    public DateTimeOffset UpdatedAt { get; set; }
    public Guid? UpdatedByEmployeeId { get; set; }
    public string UpdatedByName { get; set; } = "";
    public bool UpdatedByBot { get; set; }
    public DateTimeOffset? DeletedAt { get; set; }
    public string? DeletedByName { get; set; }
}

public sealed class WikiPageVersion
{
    public Guid Id { get; set; } = Guid.CreateVersion7();
    public Guid PageId { get; set; }
    public int Version { get; set; }
    public required string Title { get; set; }
    public string? Summary { get; set; }
    public string Content { get; set; } = "";
    public DateTimeOffset EditedAt { get; set; }
    public Guid? EditedByEmployeeId { get; set; }
    public string EditedByName { get; set; } = "";
    public bool EditedByBot { get; set; }
    public string? Note { get; set; }
}

public sealed class ProjectRecent
{
    public Guid EmployeeId { get; set; }
    public Guid ProjectId { get; set; }
    public DateTimeOffset LastWorkedAt { get; set; }
}

public sealed class WikiViewPref
{
    public Guid ProjectId { get; set; }
    public Guid UserId { get; set; }
    public string TocSide { get; set; } = WikiTocSides.Right;
    public bool TocCollapsed { get; set; }
    public DateTimeOffset UpdatedAt { get; set; }
}

public static class WikiTocSides
{
    public const string Left = "left";
    public const string Right = "right";
    public static bool IsValid(string? v) => v is Left or Right;
}

[Audited]
public sealed class WikiShareLink
{
    public Guid Id { get; set; } = Guid.CreateVersion7();
    public Guid ProjectId { get; set; }
    public string Scope { get; set; } = WikiShareRules.ScopePages;
    public Guid? RootPageId { get; set; }
    public string? Label { get; set; }
    public string? RecipientName { get; set; }
    public required string TokenHash { get; set; }
    public string? PasswordHash { get; set; }
    public DateTimeOffset ExpiresAt { get; set; }
    public DateTimeOffset? RevokedAt { get; set; }
    public string? RevokedByName { get; set; }
    public DateTimeOffset CreatedAt { get; set; }
    public Guid CreatedByUserId { get; set; }
    public string CreatedByName { get; set; } = "";
    public int ViewCount { get; set; }
    public DateTimeOffset? LastViewedAt { get; set; }
    public DateTimeOffset? LastNotifiedAt { get; set; }
}

public sealed class WikiSharePage
{
    public Guid LinkId { get; set; }
    public Guid PageId { get; set; }
    public bool IncludeChildren { get; set; }
}

public sealed class WikiShareView
{
    public Guid Id { get; set; } = Guid.CreateVersion7();
    public Guid LinkId { get; set; }
    public DateTimeOffset At { get; set; }
    public string? Ip { get; set; }
    public string? UserAgent { get; set; }
}
