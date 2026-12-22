namespace OfficeHub.Modules.Attendance.Domain;

public enum OvertimeKind
{
    Weekday,
    RestDay,
    Holiday,
}

public static class OvertimeRules
{
    public const int MaxDaysAfter = 7;
    public const int MaxDaysAhead = 31;
    public const int MinMinutes = 15;
    public const int MaxMinutesPerRequest = 12 * 60;
    public const int MonthlyLimitMinutes = 40 * 60;
    public const int YearlyLimitMinutes = 200 * 60;

    public static OvertimeKind Classify(bool isHoliday, bool hasShift) =>
        isHoliday ? OvertimeKind.Holiday : hasShift ? OvertimeKind.Weekday : OvertimeKind.RestDay;

    public static int Percent(OvertimeKind kind) => kind switch
    {
        OvertimeKind.Holiday => 300,
        OvertimeKind.RestDay => 200,
        _ => 150,
    };

    public static string Label(OvertimeKind kind) => kind switch
    {
        OvertimeKind.Holiday => "ngày lễ",
        OvertimeKind.RestDay => "ngày nghỉ tuần",
        _ => "ngày thường",
    };

    public static int MinutesOf(TimeOnly start, TimeOnly end) => end > start ? (int)(end - start).TotalMinutes : 0;

    public static (TimeOnly Start, TimeOnly End)? ShiftOverlap(Shift? shift, TimeOnly start, TimeOnly end) =>
        shift is { Type: ShiftType.Fixed, StartTime: { } ss, EndTime: { } se } && start < se && end > ss ? (ss, se) : null;

    public static bool Overlaps(TimeOnly aStart, TimeOnly aEnd, TimeOnly bStart, TimeOnly bEnd) => aStart < bEnd && aEnd > bStart;

    public static List<string> Warnings(DateOnly workDate, int monthBefore, int yearBefore, int minutes)
    {
        var w = new List<string>();
        if (monthBefore + minutes > MonthlyLimitMinutes)
            w.Add($"Tổng tăng ca tháng {workDate:MM/yyyy} sẽ là {Hours(monthBefore + minutes)} giờ, vượt giới hạn {MonthlyLimitMinutes / 60} giờ/tháng");
        if (yearBefore + minutes > YearlyLimitMinutes)
            w.Add($"Tổng tăng ca năm {workDate.Year} sẽ là {Hours(yearBefore + minutes)} giờ, vượt giới hạn {YearlyLimitMinutes / 60} giờ/năm");
        return w;
    }

    public static string Hours(int minutes) =>
        (Math.Round(minutes / 60m, 2)).ToString("0.##", System.Globalization.CultureInfo.GetCultureInfo("vi-VN"));
}
