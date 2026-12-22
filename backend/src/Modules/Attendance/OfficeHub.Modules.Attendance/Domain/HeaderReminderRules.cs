namespace OfficeHub.Modules.Attendance.Domain;

/// <summary>
/// Khung nhắc trên header (TEST-334). At: chấm vào = mốc vào ca (ca linh hoạt: giờ vào muộn nhất);
/// chấm ra = giờ hết ca, null với ca linh hoạt (nhắc vì đã đủ giờ).
/// </summary>
public sealed record HeaderReminder(PunchType Type, DateTimeOffset? At);

/// <summary>Lúc nào hiện khung nhắc chấm công trên header. Hàm thuần; chuông nhắc chấm ra vẫn theo <see cref="ReminderRules"/>.</summary>
public static class HeaderReminderRules
{
    /// <summary>Nhắc chấm vào sớm hơn mốc vào ca bấy nhiêu phút.</summary>
    public const int CheckInLeadMinutes = 30;

    public static HeaderReminder? For(DayResult day, Shift? shift, DayLeave? leave, DateTimeOffset now, TimeZoneInfo tz)
    {
        // Không ca / ngày lễ / nghỉ cả ngày / chưa vào làm → không nhắc (vẫn chấm vào thì chuông lo phần chấm ra).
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
        // Nghỉ buổi sáng → vào làm sau giờ nghỉ trưa.
        var morningOff = leave?.Morning == true ? shift.BreakEnd : null;
        var start = morningOff ?? (shift.Type == ShiftType.Fixed ? shift.StartTime : shift.LatestIn);
        if (start is not { } s) return null;
        var opensAt = morningOff is null && shift.Type == ShiftType.Flexible ? shift.EarliestIn ?? s : s;
        if (now < TimesheetCalculator.At(date, opensAt, tz).AddMinutes(-CheckInLeadMinutes)) return null;
        // Nghỉ buổi chiều → hết buổi sáng là hết ca.
        if (FixedEnd(date, shift, leave, tz) is { } end && now >= end) return null;
        return new HeaderReminder(PunchType.In, TimesheetCalculator.At(date, s, tz));
    }

    private static HeaderReminder? CheckOut(DayResult day, Shift shift, DayLeave? leave, DateTimeOffset now, TimeZoneInfo tz)
    {
        if (shift.Type == ShiftType.Flexible)
            return day.RequiredMinutes > 0 && day.WorkedMinutes >= day.RequiredMinutes ? new HeaderReminder(PunchType.Out, null) : null;
        // Vào lại sau giờ hết ca (làm thêm) → không nhắc "đã hết ca" ngay lúc vừa vào.
        return FixedEnd(day.Date, shift, leave, tz) is { } end && now >= end && day.Sessions[^1].In < end
            ? new HeaderReminder(PunchType.Out, end) : null;
    }

    private static DateTimeOffset? FixedEnd(DateOnly date, Shift shift, DayLeave? leave, TimeZoneInfo tz) =>
        shift.Type == ShiftType.Fixed && ((leave?.Afternoon == true ? shift.BreakStart : null) ?? shift.EndTime) is { } e
            ? TimesheetCalculator.At(date, e, tz) : null;
}
