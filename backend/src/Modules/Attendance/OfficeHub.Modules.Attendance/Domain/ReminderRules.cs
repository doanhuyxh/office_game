namespace OfficeHub.Modules.Attendance.Domain;

public enum ReminderKind
{
    Checkout = 0,
    MissingCheckout = 1,
}

public sealed class AttendanceReminder
{
    public Guid Id { get; set; } = Guid.CreateVersion7();
    public Guid EmployeeId { get; set; }
    public DateOnly WorkDate { get; set; }
    public ReminderKind Kind { get; set; }
    public DateTimeOffset SentAt { get; set; }
}

public sealed class ReminderSettings
{
    public const string Section = "Attendance:Reminders";
    public bool Enabled { get; set; } = true;
    public bool Email { get; set; }
    [System.ComponentModel.DataAnnotations.Range(0, 240)] public int GraceMinutes { get; set; } = 30;
    public TimeOnly FlexibleAt { get; set; } = new(21, 0);
    public TimeOnly NextMorningAt { get; set; } = new(8, 0);
}

public static class ReminderRules
{
    public static TimeOnly CheckoutDueAt(Shift? shift, ReminderSettings s)
    {
        if (shift is { Type: ShiftType.Fixed, EndTime: { } end })
        {
            var due = end.ToTimeSpan() + TimeSpan.FromMinutes(s.GraceMinutes);
            return due >= TimeSpan.FromDays(1) ? new TimeOnly(23, 59) : TimeOnly.FromTimeSpan(due);
        }
        return s.FlexibleAt;
    }

    public static bool CheckoutDue(PunchType? lastPunchToday, TimeOnly nowLocal, Shift? shift, ReminderSettings s) =>
        lastPunchToday == PunchType.In && nowLocal >= CheckoutDueAt(shift, s);

    public static bool MissingCheckoutDue(PunchType? lastPunchYesterday, bool hasOutCorrection, TimeOnly nowLocal, ReminderSettings s) =>
        lastPunchYesterday == PunchType.In && !hasOutCorrection && nowLocal >= s.NextMorningAt;
}
