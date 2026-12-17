using OfficeHub.Modules.Reporting.Infrastructure;

namespace OfficeHub.Modules.Reporting.Tests;

public class ParseMonthTests
{
    private static readonly DateOnly Today = new(2026, 12, 17);

    [Fact]
    public void Empty_is_current_month()
    {
        Assert.Equal(new DateOnly(2026, 12, 1), ReportService.ParseMonth(null, Today));
        Assert.Equal(new DateOnly(2026, 12, 1), ReportService.ParseMonth("  ", Today));
    }

    [Theory]
    [InlineData("2000-01", 2000, 1)]
    [InlineData("2026-12", 2026, 12)]
    [InlineData(" 2027-12 ", 2027, 12)]   // tháng hiện tại + 12
    public void Months_in_range_are_accepted(string month, int year, int m) =>
        Assert.Equal(new DateOnly(year, m, 1), ReportService.ParseMonth(month, Today));

    [Theory]
    [InlineData("1999-12")]
    [InlineData("0001-01")]
    [InlineData("2028-01")]   // quá 12 tháng sau
    [InlineData("9999-12")]   // từng làm AddMonths(1) ném lỗi → 500
    [InlineData("2026-13")]
    [InlineData("2026/12")]
    [InlineData("abc")]
    public void Bad_format_or_out_of_range_is_null(string month) =>
        Assert.Null(ReportService.ParseMonth(month, Today));
}
