using OfficeHub.Modules.Sales.Infrastructure;

namespace OfficeHub.Modules.Sales.Tests;

/// <summary>TEST-277: thông báo nghiệm thu gửi kế toán / người phụ trách HĐ ghi "Kèm N tệp biên bản" khi mốc có tệp.</summary>
public class MilestoneAcceptedNoticeTests
{
    [Theory]
    [InlineData(0, "")]
    [InlineData(2, " Kèm 2 tệp biên bản.")]
    public void Suffix_mentions_file_count(int count, string expected) => Assert.Equal(expected, SalesContractsLookup.AcceptedFiles(count));
}
