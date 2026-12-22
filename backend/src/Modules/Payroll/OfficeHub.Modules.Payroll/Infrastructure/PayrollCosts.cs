using Microsoft.EntityFrameworkCore;
using OfficeHub.Modules.Payroll.Contracts;
using OfficeHub.Modules.Payroll.Domain;

namespace OfficeHub.Modules.Payroll.Infrastructure;

internal sealed class PayrollCosts(PayrollDbContext db, PayrollService svc) : IPayrollCosts
{
    public async Task<IReadOnlyDictionary<Guid, EmployeeMonthCost>> MonthCostsAsync(DateOnly month, IReadOnlyCollection<Guid> employeeIds, CancellationToken ct = default)
    {
        var from = new DateOnly(month.Year, month.Month, 1);
        if (employeeIds.Count == 0 || from > svc.Today) return new Dictionary<Guid, EmployeeMonthCost>();
        var period = await db.Periods.AsNoTracking().FirstOrDefaultAsync(p => p.Month == from, ct);
        if (period is { Status: PeriodStatus.Locked })
        {
            var slips = await db.Payslips.AsNoTracking().Where(p => p.PeriodId == period.Id && employeeIds.Contains(p.EmployeeId)).ToListAsync(ct);
            return slips.ToDictionary(p => p.EmployeeId, p => new EmployeeMonthCost(p.EmployeeId, CostOf(svc.Read(p)), false));
        }
        var current = from == new DateOnly(svc.Today.Year, svc.Today.Month, 1);
        var (_, built) = await svc.BuildAsync(from, period?.Id, employeeIds, ct, assumeFullAttendance: current);
        return built.ToDictionary(x => x.EmployeeId, x => new EmployeeMonthCost(x.EmployeeId, CostOf(x.Data), true));
    }

    public async Task<PayrollMonthTotal> MonthTotalAsync(DateOnly month, CancellationToken ct = default)
    {
        var from = new DateOnly(month.Year, month.Month, 1);
        if (from > svc.Today) return new PayrollMonthTotal(0, true);
        var period = await db.Periods.AsNoTracking().FirstOrDefaultAsync(p => p.Month == from, ct);
        if (period is { Status: PeriodStatus.Locked })
        {
            var slips = await db.Payslips.AsNoTracking().Where(p => p.PeriodId == period.Id).ToListAsync(ct);
            return new PayrollMonthTotal(slips.Sum(p => CostOf(svc.Read(p))), false);
        }
        var current = from == new DateOnly(svc.Today.Year, svc.Today.Month, 1);
        var (_, built) = await svc.BuildAsync(from, period?.Id, null, ct, assumeFullAttendance: current);
        return new PayrollMonthTotal(built.Sum(x => CostOf(x.Data)), true);
    }

    internal static long CostOf(PayslipData d) => (long)Math.Round(d.EmployerCost, MidpointRounding.AwayFromZero);
}
