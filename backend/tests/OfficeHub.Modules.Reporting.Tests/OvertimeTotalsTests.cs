using OfficeHub.Modules.Reporting.Domain;

namespace OfficeHub.Modules.Reporting.Tests;

public class OvertimeTotalsTests
{
    [Fact]
    public void Counts_only_people_with_overtime_but_no_amount() =>
        Assert.Equal(2, OvertimeTotals.MissingSalaryRows([(120, null), (0, null), (60, 150_000m), (30, null)]));

    [Fact]
    public void Note_only_when_missing()
    {
        Assert.Null(OvertimeTotals.TotalNote(0));
        Assert.Contains("3 người", OvertimeTotals.TotalNote(3));
    }
}
