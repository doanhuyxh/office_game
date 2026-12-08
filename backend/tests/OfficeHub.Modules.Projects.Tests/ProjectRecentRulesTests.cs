using OfficeHub.Modules.Projects.Domain;

namespace OfficeHub.Modules.Projects.Tests;

public class ProjectRecentRulesTests
{
    private static readonly DateTimeOffset T0 = new(2026, 12, 8, 1, 0, 0, TimeSpan.Zero);

    // Thứ tự cũ (Status, Name) do DB trả: A, B, C (Active) rồi D (Closed)
    private static readonly string[] OldOrder = ["A", "B", "C", "D"];

    private static List<string> Order(Dictionary<string, DateTimeOffset> worked) =>
        ProjectRecentRules.Order(OldOrder, p => worked.TryGetValue(p, out var t) ? t : null);

    [Fact]
    public void Never_worked_keeps_old_order() => Assert.Equal(OldOrder, Order([]));

    [Fact]
    public void Worked_projects_first_newest_first_rest_keep_old_order()
    {
        var order = Order(new() { ["C"] = T0, ["D"] = T0.AddMinutes(5) });
        Assert.Equal(["D", "C", "A", "B"], order);
    }

    [Fact]
    public void Each_viewer_has_own_order()
    {
        var a = Order(new() { ["B"] = T0 });
        var b = Order(new() { ["D"] = T0, ["A"] = T0.AddDays(-1) });
        Assert.Equal(["B", "A", "C", "D"], a);
        Assert.Equal(["D", "A", "B", "C"], b);
    }

    [Fact]
    public void Same_time_keeps_old_order()
    {
        var order = Order(new() { ["C"] = T0, ["B"] = T0 });
        Assert.Equal(["B", "C", "A", "D"], order);
    }
}
