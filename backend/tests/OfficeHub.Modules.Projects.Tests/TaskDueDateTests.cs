using OfficeHub.Modules.Projects.Domain;

namespace OfficeHub.Modules.Projects.Tests;

public class TaskDueDateTests
{
    private static readonly DateOnly Today = new(2026, 11, 9);

    [Theory]
    [InlineData(null, null, true)]
    [InlineData("2026-11-09", null, true)]
    [InlineData("2026-11-20", null, true)]
    [InlineData("2026-11-08", null, false)]
    [InlineData("2026-11-01", "2026-11-01", true)]
    [InlineData("2026-11-02", "2026-11-01", false)]
    public void DueDateError(string? due, string? previous, bool ok) =>
        Assert.Equal(ok, EffortRules.DueDateError(due is null ? null : DateOnly.Parse(due), previous is null ? null : DateOnly.Parse(previous), Today) is null);
}
