namespace OfficeHub.Modules.Leave.Contracts;

public enum LeaveHalf { Morning = 1, Afternoon = 2 }

public sealed record LeaveDay(Guid EmployeeId, DateOnly Date, decimal Fraction, LeaveHalf? Half, string TypeName, bool IsPaid);

public interface ILeaveCalendar
{
    Task<IReadOnlyList<LeaveDay>> GetApprovedAsync(IReadOnlyCollection<Guid> employeeIds, DateOnly from, DateOnly to, CancellationToken ct = default);
}
