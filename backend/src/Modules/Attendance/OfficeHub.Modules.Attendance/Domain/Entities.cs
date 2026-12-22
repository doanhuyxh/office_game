using OfficeHub.BuildingBlocks.Auditing;
namespace OfficeHub.Modules.Attendance.Domain;

public enum ShiftType
{
    Fixed = 0,
    Flexible = 1,
}

[Audited]
public sealed class Shift
{
    public Guid Id { get; set; } = Guid.CreateVersion7();
    public required string Name { get; set; }
    public ShiftType Type { get; set; }

    public TimeOnly? StartTime { get; set; }
    public TimeOnly? EndTime { get; set; }
    public int GraceMinutes { get; set; } = 5;

    public int RequiredMinutes { get; set; } = 480;
    public TimeOnly? EarliestIn { get; set; }
    public TimeOnly? LatestIn { get; set; }

    public TimeOnly? BreakStart { get; set; }
    public TimeOnly? BreakEnd { get; set; }

    public DateTimeOffset CreatedAt { get; set; }
    public DateTimeOffset? DeletedAt { get; set; }

    internal Shift Copy() => (Shift)MemberwiseClone();
}

[Audited]
public sealed class ScheduleEntry
{
    public Guid Id { get; set; } = Guid.CreateVersion7();
    public Guid? EmployeeId { get; set; }
    public DateOnly EffectiveFrom { get; set; }
    public DayOfWeek DayOfWeek { get; set; }
    public Guid? ShiftId { get; set; }
    public DateTimeOffset CreatedAt { get; set; }

    internal ScheduleEntry Copy() => (ScheduleEntry)MemberwiseClone();
}

public enum PunchType { In = 0, Out = 1 }

public enum PunchSource
{
    Web = 0,
    Office3D = 1,
    Device = 2,
    Manual = 3,
    Mcp = 4,
}

public enum WorkMode { Onsite = 0, Remote = 1 }

public sealed class AttendanceEvent
{
    public Guid Id { get; set; } = Guid.CreateVersion7();
    public Guid EmployeeId { get; set; }
    public DateTimeOffset OccurredAt { get; set; }
    public DateOnly WorkDate { get; set; }
    public PunchType Type { get; set; }
    public PunchSource Source { get; set; }
    public WorkMode WorkMode { get; set; }
    public string? Ip { get; set; }
    public string? UserAgent { get; set; }
    public string? Note { get; set; }
    public string? IdempotencyKey { get; set; }
}

[Audited]
public sealed class Holiday
{
    public const int NameMaxLength = 150;

    public Guid Id { get; set; } = Guid.CreateVersion7();
    public DateOnly Date { get; set; }
    public required string Name { get; set; }
}

public enum CorrectionStatus { Pending = 0, Approved = 1, Rejected = 2, Cancelled = 3 }

public sealed class AttendanceCorrection
{
    public Guid Id { get; set; } = Guid.CreateVersion7();
    public Guid EmployeeId { get; set; }
    public DateOnly WorkDate { get; set; }
    public PunchType Type { get; set; }
    public TimeOnly Time { get; set; }
    public WorkMode WorkMode { get; set; }
    public required string Reason { get; set; }
    public CorrectionStatus Status { get; set; }
    public Guid? ApprovalRequestId { get; set; }
    public string? RejectReason { get; set; }
    public DateTimeOffset CreatedAt { get; set; }
    public DateTimeOffset? DecidedAt { get; set; }
}

public enum OvertimeStatus { Pending = 0, Approved = 1, Rejected = 2, Cancelled = 3 }

public sealed class OvertimeRequest
{
    public Guid Id { get; set; } = Guid.CreateVersion7();
    public Guid EmployeeId { get; set; }
    public DateOnly WorkDate { get; set; }
    public TimeOnly StartTime { get; set; }
    public TimeOnly EndTime { get; set; }
    public int Minutes { get; set; }
    public required string Reason { get; set; }
    public OvertimeStatus Status { get; set; }
    public Guid? ApprovalRequestId { get; set; }
    public string? RejectReason { get; set; }
    public DateTimeOffset CreatedAt { get; set; }
    public DateTimeOffset? DecidedAt { get; set; }
}
