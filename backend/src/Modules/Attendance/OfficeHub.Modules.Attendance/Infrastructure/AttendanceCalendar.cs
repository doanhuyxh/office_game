using System.Collections.Frozen;
using System.Collections.Immutable;
using System.ComponentModel;
using Microsoft.EntityFrameworkCore;
using OfficeHub.BuildingBlocks.Caching;
using OfficeHub.Modules.Attendance.Domain;

namespace OfficeHub.Modules.Attendance.Infrastructure;

public static class AttendanceCacheTags
{
    public const string Calendar = "attendance:calendar";
}

[ImmutableObject(true)]
internal sealed record AttendanceCalendarSnapshot(
    FrozenDictionary<Guid, Shift> Shifts,
    ImmutableArray<ScheduleEntry> Schedules,
    FrozenDictionary<DateOnly, string> Holidays)
{
    public Shift? Shift(Guid id) => Shifts.TryGetValue(id, out var s) ? s.Copy() : null;

    public Dictionary<Guid, Shift> ShiftCopies() => Shifts.ToDictionary(kv => kv.Key, kv => kv.Value.Copy());

    public List<ScheduleEntry> SchedulesFor(Guid employeeId) =>
        Schedules.Where(s => s.EmployeeId == null || s.EmployeeId == employeeId).Select(s => s.Copy()).ToList();

    public List<ScheduleEntry> SchedulesFor(IEnumerable<Guid> employeeIds)
    {
        var ids = employeeIds.ToHashSet();
        return Schedules.Where(s => s.EmployeeId == null || ids.Contains(s.EmployeeId.Value)).Select(s => s.Copy()).ToList();
    }

    public bool IsHoliday(DateOnly date) => Holidays.ContainsKey(date);

    public Dictionary<DateOnly, string> HolidaysIn(DateOnly from, DateOnly to) =>
        Holidays.Where(h => h.Key >= from && h.Key <= to).ToDictionary(h => h.Key, h => h.Value);

    public HashSet<DateOnly> HolidayDatesIn(DateOnly from, DateOnly to) =>
        Holidays.Keys.Where(d => d >= from && d <= to).ToHashSet();
}

internal sealed class AttendanceCalendar(AttendanceDbContext db, CatalogCache cache)
{
    public ValueTask<AttendanceCalendarSnapshot> GetAsync(CancellationToken ct = default) =>
        cache.GetAsync(AttendanceCacheTags.Calendar, AttendanceCacheTags.Calendar, LoadAsync, ct);

    private async Task<AttendanceCalendarSnapshot> LoadAsync(CancellationToken ct)
    {
        var shifts = await db.Shifts.IgnoreQueryFilters().AsNoTracking().ToListAsync(ct);
        var schedules = await db.Schedules.AsNoTracking().ToListAsync(ct);
        var holidays = await db.Holidays.AsNoTracking().Select(h => new { h.Date, h.Name }).ToListAsync(ct);
        return new AttendanceCalendarSnapshot(
            shifts.ToFrozenDictionary(s => s.Id),
            [.. schedules],
            holidays.GroupBy(h => h.Date).ToFrozenDictionary(g => g.Key, g => g.First().Name));
    }
}
