namespace OfficeHub.Modules.Attendance.Contracts;

public interface IAttendanceReports
{
    Task<IReadOnlyDictionary<Guid, TimesheetMonth>> MonthAsync(IReadOnlyCollection<Guid> employeeIds, DateOnly monthStart, CancellationToken ct = default);

    Task<IReadOnlyList<OvertimeEntry>> ApprovedOvertimeAsync(IReadOnlyCollection<Guid> employeeIds, DateOnly from, DateOnly to, CancellationToken ct = default);
}

public sealed record OvertimeEntry(Guid EmployeeId, DateOnly WorkDate, string StartTime, string EndTime, int Minutes, string Kind, int Percent, string Reason);

public sealed record TimesheetDay(DateOnly Date, string Status, int WorkedMinutes, int RequiredMinutes, int LateMinutes, int ShortMinutes,
    decimal LeaveFraction, string? LeaveName, string? HolidayName, int OvertimeMinutes, string? WorkMode, DateTimeOffset? FirstIn, DateTimeOffset? LastOut);

public sealed record TimesheetTotals(int WorkDays, int PresentDays, int AbsentDays, int LateCount, int LateMinutes, int ShortMinutes,
    int WorkedMinutes, int RequiredMinutes, int OnsiteDays, int RemoteDays, int MissingCheckoutDays, decimal LeaveDays, int OvertimeMinutes);

public sealed record TimesheetMonth(Guid EmployeeId, IReadOnlyList<TimesheetDay> Days, TimesheetTotals Totals);
