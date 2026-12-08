using OfficeHub.Modules.Projects.Domain;

namespace OfficeHub.Modules.Projects.Tests;

/// <summary>TEST-277: biên bản / ảnh nghiệm thu mốc — tối đa 10 tệp / mốc, cỡ như bình luận (ảnh 10 MB, tệp khác 25 MB), khoá S3 riêng của mốc.</summary>
public class MilestoneFileRulesTests
{
    [Theory]
    [InlineData(0, 10, true)]
    [InlineData(0, 11, false)]
    [InlineData(8, 2, true)]
    [InlineData(8, 3, false)]
    [InlineData(10, 1, false)]
    public void Count_limit_is_ten_per_milestone(int existing, int adding, bool ok) =>
        Assert.Equal(ok, MilestoneFileRules.CountError(existing, adding) is null);

    [Fact]
    public void No_room_to_request_ticket_when_full()
    {
        Assert.True(MilestoneFileRules.HasRoom(9));
        Assert.False(MilestoneFileRules.HasRoom(10));
        Assert.Equal("Mỗi mốc đính kèm tối đa 10 tệp", MilestoneFileRules.CountError(10, 1));
    }

    [Theory]
    [InlineData("bien-ban.pdf", 25L * 1024 * 1024, true)]
    [InlineData("bien-ban.pdf", 25L * 1024 * 1024 + 1, false)]
    [InlineData("anh.jpg", 10L * 1024 * 1024, true)]
    [InlineData("anh.jpg", 10L * 1024 * 1024 + 1, false)]
    public void Size_limits_same_as_comments(string name, long size, bool ok)
    {
        var type = name.EndsWith(".pdf") ? "application/pdf" : "image/jpeg";
        Assert.Equal(ok, CommentFileRules.ValidateUpload(name, type, size).Count == 0);
    }

    [Fact]
    public void File_key_is_under_project_milestone_prefix()
    {
        var p = Guid.Parse("01a1cb11-4644-716a-bf4d-8ab17b2f159b");
        var m = Guid.Parse("01a254ae-8b98-78e9-9be8-a667c2c86709");
        var t = Guid.Parse("01a254ae-417e-71a9-8970-4462f6a68cd9");
        Assert.Equal($"projects/{p:N}/milestones/{m:N}/{t:N}/Bien-ban-nghiem-thu.pdf", MilestoneFileRules.FileKey(p, m, t, "Biên bản nghiệm thu.pdf"));
    }
}
