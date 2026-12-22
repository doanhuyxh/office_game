namespace OfficeHub.Modules.Leave.Contracts;

public interface ILeaveBalances
{
    Task<IReadOnlyDictionary<Guid, LeaveBalanceInfo>> GetAsync(IReadOnlyCollection<Guid> employeeIds, CancellationToken ct = default);
}

public sealed record LeaveBalanceInfo(Guid EmployeeId, int Year, int EntitlementThisYear, decimal AccruedThisYear, decimal CarriedFromPreviousYears,
    decimal AdjustedThisYear, decimal UsedThisYear, decimal Pending, decimal Available);
