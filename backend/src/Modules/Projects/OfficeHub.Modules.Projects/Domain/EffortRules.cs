namespace OfficeHub.Modules.Projects.Domain;

public static class EffortRules
{
    public const int MaxMonths = 24;

    public static string? DueDateError(DateOnly? due, DateOnly? previousDue, DateOnly today) =>
        due is { } d && d < today && d != previousDue ? "Hạn không được trước hôm nay" : null;

    public static DateOnly MonthStart(DateOnly d) => new(d.Year, d.Month, 1);
    public static DateOnly MonthEnd(DateOnly m) => MonthStart(m).AddMonths(1).AddDays(-1);

    public static decimal DefaultPercent(int activeProjectsInMonth) => activeProjectsInMonth <= 1 ? 100 : Math.Round(100m / activeProjectsInMonth, 2);

    public static decimal Percent(decimal? explicitPercent, int activeProjectsInMonth) => explicitPercent ?? DefaultPercent(activeProjectsInMonth);

    public static decimal ManDays(decimal presentDays, decimal percent) => Math.Round(presentDays * percent / 100m, 2);

    public static bool ActiveIn(DateOnly month, DateOnly start, DateOnly? end, DateOnly? closedOn)
    {
        var to = new[] { end, closedOn }.Where(x => x is not null).Select(x => x!.Value).DefaultIfEmpty(DateOnly.MaxValue).Min();
        return start <= MonthEnd(month) && to >= MonthStart(month);
    }

    public static List<DateOnly> Months(DateOnly from, DateOnly to)
    {
        var list = new List<DateOnly>();
        for (var m = MonthStart(from); m <= MonthStart(to); m = m.AddMonths(1)) list.Add(m);
        return list.Count > MaxMonths ? list[^MaxMonths..] : list;
    }

    public static string? CheckTotal(decimal newPercent, decimal otherProjectsExplicitSum) =>
        newPercent is < 0 or > 100 ? "Phân bổ từ 0 đến 100 %"
        : newPercent + otherProjectsExplicitSum > 100 ? $"Tổng phân bổ tháng này vượt 100 % (dự án khác đã {otherProjectsExplicitSum:0.##} %)" : null;

    public static DateOnly MonthToFreeze(DateOnly today) => MonthStart(today).AddMonths(-1);

    public static string TaskCode(string projectCode, int number) => $"{projectCode}-{number}";

    public static bool IsOverdue(DateOnly? dueOn, bool done, DateOnly today) => !done && dueOn is { } d && d < today;
}
