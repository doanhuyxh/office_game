using OfficeHub.Modules.Attendance.Domain;

namespace OfficeHub.Modules.Attendance.Tests;

/// <summary>Khung nhắc chấm công trên header (TEST-334).</summary>
public class HeaderReminderRulesTests
{
    private static readonly TimeZoneInfo Tz = TimeZoneInfo.FindSystemTimeZoneById("Asia/Ho_Chi_Minh");
    private static readonly DateOnly Day = new(2026, 12, 22);
    private static readonly Shift Fixed = new()
    {
        Name = "HC", Type = ShiftType.Fixed, StartTime = new(8, 30), EndTime = new(17, 30), BreakStart = new(12, 0), BreakEnd = new(13, 0),
    };
    private static readonly Shift Flexible = new()
    {
        Name = "Linh hoạt", Type = ShiftType.Flexible, RequiredMinutes = 480, EarliestIn = new(7, 0), LatestIn = new(10, 0),
    };
    private static readonly DayLeave Morning = new(0.5m, true, false, "Phép năm");
    private static readonly DayLeave Afternoon = new(0.5m, false, true, "Phép năm");

    private static DateTimeOffset T(string hhmm) => TimesheetCalculator.At(Day, TimeOnly.Parse(hhmm), Tz);

    /// <summary>punches: giờ chấm xen kẽ vào, ra, vào…</summary>
    private static HeaderReminder? Run(string now, Shift? shift, string[] punches, DayLeave? leave = null, bool holiday = false)
    {
        var events = punches.Select((p, i) => new Punch(T(p), i % 2 == 0 ? PunchType.In : PunchType.Out, WorkMode.Remote));
        var day = TimesheetCalculator.Compute(Day, events, shift, holiday, T(now), Tz, leave);
        return HeaderReminderRules.For(day, shift, leave, T(now), Tz);
    }

    [Theory]
    [InlineData("07:59", false)]
    [InlineData("08:00", true)]
    [InlineData("09:35", true)]
    [InlineData("17:29", true)]
    [InlineData("17:30", false)]
    public void Fixed_shift_check_in_from_30_minutes_before_until_end(string now, bool shown) =>
        Assert.Equal(shown ? new HeaderReminder(PunchType.In, T("08:30")) : null, Run(now, Fixed, []));

    [Theory]
    [InlineData("17:29", false)]
    [InlineData("17:30", true)]
    [InlineData("20:00", true)]
    public void Fixed_shift_check_out_from_end(string now, bool shown) =>
        Assert.Equal(shown ? new HeaderReminder(PunchType.Out, T("17:30")) : null, Run(now, Fixed, ["08:20"]));

    [Fact]
    public void Checked_out_is_not_reminded_again()
    {
        Assert.Null(Run("13:30", Fixed, ["08:20", "12:00"]));
        Assert.Null(Run("18:00", Fixed, ["08:20", "17:35"]));
    }

    [Fact]
    public void Back_in_after_shift_end_is_not_reminded() => Assert.Null(Run("19:00", Fixed, ["08:20", "17:35", "18:30"]));

    [Fact]
    public void Day_off_holiday_and_full_leave_are_not_reminded()
    {
        var full = new DayLeave(1, true, true, "Phép năm");
        foreach (var punches in new string[][] { [], ["08:20"] })
        {
            Assert.Null(Run("18:00", null, punches));
            Assert.Null(Run("18:00", Fixed, punches, holiday: true));
            Assert.Null(Run("18:00", Fixed, punches, full));
        }
        Assert.Null(Run("09:00", null, []));
        Assert.Null(Run("09:00", Fixed, [], holiday: true));
        Assert.Null(Run("09:00", Fixed, [], full));
    }

    [Fact]
    public void Morning_leave_starts_after_break()
    {
        Assert.Null(Run("12:29", Fixed, [], Morning));
        Assert.Equal(new HeaderReminder(PunchType.In, T("13:00")), Run("12:30", Fixed, [], Morning));
    }

    [Fact]
    public void Afternoon_leave_ends_at_break()
    {
        Assert.Equal(new HeaderReminder(PunchType.In, T("08:30")), Run("11:59", Fixed, [], Afternoon));
        Assert.Null(Run("12:00", Fixed, [], Afternoon));
        Assert.Equal(new HeaderReminder(PunchType.Out, T("12:00")), Run("12:00", Fixed, ["08:20"], Afternoon));
    }

    [Fact]
    public void Flexible_shift_uses_earliest_latest_and_worked_time()
    {
        Assert.Null(Run("06:29", Flexible, []));
        Assert.Equal(new HeaderReminder(PunchType.In, T("10:00")), Run("06:30", Flexible, []));
        Assert.Null(Run("16:59", Flexible, ["09:00"]));
        Assert.Equal(new HeaderReminder(PunchType.Out, null), Run("17:00", Flexible, ["09:00"]));
    }
}
