namespace OfficeHub.Modules.Payroll.Contracts;

public interface IPayrollCosts
{
    Task<IReadOnlyDictionary<Guid, EmployeeMonthCost>> MonthCostsAsync(DateOnly month, IReadOnlyCollection<Guid> employeeIds, CancellationToken ct = default);

    Task<PayrollMonthTotal> MonthTotalAsync(DateOnly month, CancellationToken ct = default);
}

public sealed record PayrollMonthTotal(long Cost, bool Estimated);

public sealed record EmployeeMonthCost(Guid EmployeeId, long Cost, bool Estimated);
