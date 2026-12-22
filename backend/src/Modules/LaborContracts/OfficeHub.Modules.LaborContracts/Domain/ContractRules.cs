namespace OfficeHub.Modules.LaborContracts.Domain;

public enum ReminderKind { Days30, Days7 }

public enum ProbationReminderKind { Days7, Days3, Overdue }

public static class ContractRules
{
    public const int MaxFixedMonths = 36;
    public const int MaxProbationDays = 180;
    public const int RemindDays = 30;
    public const int RemindDaysFinal = 7;
    public const int ProbationRemindDays = 7;
    public const int ProbationRemindDaysFinal = 3;
    public const int ProbationOverdueWindowDays = 7;
    public const long MaxFileBytes = 10 * 1024 * 1024;
    public static readonly IReadOnlyDictionary<string, string> AllowedFiles = new Dictionary<string, string>
    {
        ["application/pdf"] = ".pdf", ["image/jpeg"] = ".jpg", ["image/png"] = ".png",
    };

    public static string FormatNumber(int seq, int year, ContractType type) =>
        $"{seq:000}/{year}/{(type == ContractType.Probation ? "HĐTV" : "HĐLĐ")}";

    public static int NextSeq(IEnumerable<string> numbers, int year)
    {
        var prefix = new System.Text.RegularExpressions.Regex($@"^\s*(\d{{1,6}})/{year}/");
        return numbers.Select(n => prefix.Match(n)).Where(m => m.Success).Select(m => int.Parse(m.Groups[1].Value)).DefaultIfEmpty(0).Max() + 1;
    }

    public static List<(string Field, string Message)> ValidateTerm(ContractType type, DateOnly start, DateOnly? end)
    {
        var e = new List<(string, string)>();
        switch (type)
        {
            case ContractType.Indefinite:
                if (end is not null) e.Add(("endDate", "Hợp đồng không xác định thời hạn không có ngày kết thúc"));
                break;
            case ContractType.Fixed:
                if (end is not { } fe) e.Add(("endDate", "Hợp đồng xác định thời hạn cần ngày kết thúc"));
                else if (fe <= start) e.Add(("endDate", "Ngày kết thúc phải sau ngày bắt đầu"));
                else if (fe >= start.AddMonths(MaxFixedMonths)) e.Add(("endDate", $"Hợp đồng xác định thời hạn tối đa {MaxFixedMonths} tháng"));
                break;
            case ContractType.Probation:
                if (end is not { } pe) e.Add(("endDate", "Hợp đồng thử việc cần ngày kết thúc"));
                else if (pe < start) e.Add(("endDate", "Ngày kết thúc phải từ ngày bắt đầu trở đi"));
                else if (pe.DayNumber - start.DayNumber + 1 > MaxProbationDays) e.Add(("endDate", $"Thời gian thử việc tối đa {MaxProbationDays} ngày"));
                break;
        }
        return e;
    }

    public static DateOnly? EffectiveEnd(DateOnly? end, DateOnly? terminatedOn) =>
        terminatedOn is { } t ? (end is { } e && e < t ? e : t) : end;

    public static ContractStatus Status(DateOnly start, DateOnly? end, DateOnly? terminatedOn, DateOnly today) =>
        terminatedOn is not null ? ContractStatus.Terminated
        : start > today ? ContractStatus.Upcoming
        : end is { } e && e < today ? ContractStatus.Expired
        : ContractStatus.Active;

    public static bool Overlaps(DateOnly aStart, DateOnly? aEnd, DateOnly bStart, DateOnly? bEnd) =>
        (aEnd is null || bStart <= aEnd) && (bEnd is null || aStart <= bEnd);

    public static ReminderKind? DueReminder(DateOnly end, DateOnly today, bool reminded30, bool reminded7)
    {
        var left = end.DayNumber - today.DayNumber;
        if (left < 0) return null;
        if (left <= RemindDaysFinal) return reminded7 ? null : ReminderKind.Days7;
        if (left <= RemindDays) return reminded30 ? null : ReminderKind.Days30;
        return null;
    }

    public static ProbationReminderKind? DueProbationReminder(DateOnly end, DateOnly today, bool reminded7, bool reminded3, bool overdueSent)
    {
        var left = end.DayNumber - today.DayNumber;
        if (left < 0) return -left <= ProbationOverdueWindowDays && !overdueSent ? ProbationReminderKind.Overdue : null;
        if (left <= ProbationRemindDaysFinal) return reminded3 ? null : ProbationReminderKind.Days3;
        if (left <= ProbationRemindDays) return reminded7 ? null : ProbationReminderKind.Days7;
        return null;
    }

    public static ProbationReminderKind? DueProbationReminder(LaborContract c, IEnumerable<LaborContract> employeeContracts, DateOnly today)
    {
        if (c.Type != ContractType.Probation || c.TerminatedOn is not null || c.DeletedAt is not null || c.EndDate is not { } end) return null;
        if (employeeContracts.Any(o => o.Id != c.Id && o.EmployeeId == c.EmployeeId && o.DeletedAt is null && o.StartDate >= end)) return null;
        return DueProbationReminder(end, today, c.Reminded7At is not null, c.Reminded3At is not null, c.OverdueRemindedAt is not null);
    }

    public static decimal? EffectiveValue(decimal? contractValue, IEnumerable<(DateOnly EffectiveDate, decimal? Value)> amendments, DateOnly date) =>
        amendments.Where(a => a.Value is not null && a.EffectiveDate <= date).OrderBy(a => a.EffectiveDate).LastOrDefault().Value ?? contractValue;
}
