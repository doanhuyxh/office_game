namespace OfficeHub.Modules.Leave.Domain;

public static class AnnualLeavePolicy
{
    public const int BaseDaysPerYear = 12;
    public const int SeniorityStepYears = 5;

    public static int EntitlementForYear(int year, DateOnly joinedAt)
    {
        var jan1 = new DateOnly(year, 1, 1);
        var years = jan1 <= joinedAt ? 0 : FullYearsBetween(joinedAt, jan1);
        return BaseDaysPerYear + years / SeniorityStepYears;
    }

    public static decimal AccruedInYear(int year, DateOnly joinedAt, DateOnly? leftAt, DateOnly asOf)
    {
        if (year < joinedAt.Year || year > asOf.Year) return 0;
        var startMonth = year == joinedAt.Year ? joinedAt.Month : 1;
        var endMonth = year == asOf.Year ? asOf.Month : 12;
        if (leftAt is { } l)
        {
            if (l.Year < year) return 0;
            if (l.Year == year) endMonth = Math.Min(endMonth, l.Month);
        }
        var months = Math.Max(0, endMonth - startMonth + 1);
        return Math.Round(EntitlementForYear(year, joinedAt) * months / 12m, 2);
    }

    public static decimal AccruedTotal(DateOnly joinedAt, DateOnly? leftAt, DateOnly asOf)
    {
        decimal total = 0;
        for (var y = joinedAt.Year; y <= asOf.Year; y++) total += AccruedInYear(y, joinedAt, leftAt, asOf);
        return total;
    }

    private static int FullYearsBetween(DateOnly from, DateOnly to)
    {
        var years = to.Year - from.Year;
        if (to < from.AddYears(years)) years--;
        return Math.Max(0, years);
    }
}
