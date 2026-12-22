namespace OfficeHub.Modules.Payroll.Contracts;

public static class PayRules
{
    public const int HoursPerDay = 8;

    public static decimal? DailyWage(decimal? salary, int standardDays) =>
        salary is { } s && standardDays > 0 ? s / standardDays : null;

    public static decimal? HourlyWage(decimal? salary, int standardDays) =>
        DailyWage(salary, standardDays) is { } d ? d / HoursPerDay : null;

    public static decimal? OvertimeAmount(int minutes, decimal? hourlyWage, int percent) =>
        hourlyWage is { } h ? RoundVnd(minutes / 60m * h * percent / 100m) : null;

    public static decimal? LeavePayout(decimal availableDays, decimal? dailyWage) =>
        dailyWage is { } d ? RoundVnd(Math.Max(0, availableDays) * d) : null;

    public static decimal RoundVnd(decimal v) => Math.Round(v, 0, MidpointRounding.AwayFromZero);
}
