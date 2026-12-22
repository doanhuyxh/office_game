namespace OfficeHub.Modules.Attendance.Domain;

public sealed record HeaderReminder(PunchType Type, DateTimeOffset? At);

public static class HeaderReminderRules
{
    public const int CheckInLeadMinutes = 30;

    public static HeaderReminder? For(DayResult day, Shift? shift, DayLeave? leave, DateTimeOffset now, TimeZoneInfo tz)
    {
        if (shift is null || !day.Scheduled || day.LeaveFraction >= 1) return null;
        return day.Status switch
        {
            DayStatus.NotYet => CheckIn(day.Date, shift, leave, now, tz),
            DayStatus.Working => CheckOut(day, shift, leave, now, tz),
            _ => null,
        };
    }

    private static HeaderReminder? CheckIn(DateOnly date, Shift shift, DayLeave? leave, DateTimeOffset now, TimeZoneInfo tz)
    {
        var morningOff = leave?.Morning == true ? shift.BreakEnd : null;
        var start = morningOff ?? (shift.Type == ShiftType.Fixed ? shift.StartTime : shift.LatestIn);
        if (start is not { } s) return null;
        var opensAt = morningOff is null && shift.Type == ShiftType.Flexible ? shift.EarliestIn ?? s : s;
        if (now < TimesheetCalculator.At(date, opensAt, tz).AddMinutes(-CheckInLeadMinutes)) return null;
        if (FixedEnd(date, shift, leave, tz) is { } end && now >= end) return null;
        return new HeaderReminder(PunchType.In, TimesheetCalculator.At(date, s, tz));
    }

    private static HeaderReminder? CheckOut(DayResult day, Shift shift, DayLeave? leave, DateTimeOffset now, TimeZoneInfo tz)
    {
        if (shift.Type == ShiftType.Flexible)
            return day.RequiredMinutes > 0 && day.WorkedMinutes >= day.RequiredMinutes ? new HeaderReminder(PunchType.Out, null) : null;
        return FixedEnd(day.Date, shift, leave, tz) is { } end && now >= end && day.Sessions[^1].In < end
            ? new HeaderReminder(PunchType.Out, end) : null;
    }

    private static DateTimeOffset? FixedEnd(DateOnly date, Shift shift, DayLeave? leave, TimeZoneInfo tz) =>
        shift.Type == ShiftType.Fixed && ((leave?.Afternoon == true ? shift.BreakStart : null) ?? shift.EndTime) is { } e
            ? TimesheetCalculator.At(date, e, tz) : null;
}
