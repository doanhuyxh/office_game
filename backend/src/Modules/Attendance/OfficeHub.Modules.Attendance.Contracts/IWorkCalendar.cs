namespace OfficeHub.Modules.Attendance.Contracts;

public interface IWorkCalendar
{
    Task<IReadOnlyList<DateOnly>> WorkingDaysAsync(Guid employeeId, DateOnly from, DateOnly to, CancellationToken ct = default);
    Task<int> StandardDaysAsync(Guid employeeId, DateOnly from, DateOnly to, CancellationToken ct = default);
    Task<IReadOnlyList<DateOnly>> ScheduledDatesAsync(Guid employeeId, DateOnly from, DateOnly to, CancellationToken ct = default);
}
