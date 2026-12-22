using OfficeHub.Modules.Sales.Infrastructure;

namespace OfficeHub.Modules.Sales.Tests;

public class MilestoneAcceptedNoticeTests
{
    [Theory]
    [InlineData(0, "")]
    [InlineData(2, " Kèm 2 tệp biên bản.")]
    public void Suffix_mentions_file_count(int count, string expected) => Assert.Equal(expected, SalesContractsLookup.AcceptedFiles(count));
}
