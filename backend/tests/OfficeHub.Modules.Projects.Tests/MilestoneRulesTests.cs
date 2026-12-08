using OfficeHub.Modules.Projects.Domain;

namespace OfficeHub.Modules.Projects.Tests;

/// <summary>TEST-276: nghiệm thu mốc còn việc chưa xong → cảnh báo, xác nhận (force) thì cho qua và nối ghi chú.</summary>
public class MilestoneRulesTests
{
    [Theory]
    [InlineData(0, false, false)]
    [InlineData(0, true, false)]
    [InlineData(2, false, true)]
    [InlineData(2, true, false)]
    public void Open_tasks_block_only_without_force(int open, bool force, bool blocked) =>
        Assert.Equal(blocked, MilestoneRules.OpenTasksBlock(open, force));

    [Fact]
    public void No_open_tasks_keeps_note()
    {
        Assert.Null(MilestoneRules.AcceptNote(null, 0));
        Assert.Equal("Biên bản số 1", MilestoneRules.AcceptNote("Biên bản số 1", 0));
        Assert.Equal(MilestoneRules.MaxNote, MilestoneRules.AcceptNote(new string('a', 1500), 0)!.Length);
    }

    [Fact]
    public void Forced_appends_suffix()
    {
        Assert.Equal("(Nghiệm thu khi còn 2 việc chưa xong)", MilestoneRules.AcceptNote(null, 2));
        Assert.Equal("Biên bản số 1\n(Nghiệm thu khi còn 2 việc chưa xong)", MilestoneRules.AcceptNote("Biên bản số 1", 2));
    }

    [Fact]
    public void Forced_long_note_keeps_suffix_within_limit()
    {
        var n = MilestoneRules.AcceptNote(new string('a', 1000), 3)!;
        Assert.Equal(MilestoneRules.MaxNote, n.Length);
        Assert.EndsWith(MilestoneRules.ForcedSuffix(3), n);
    }

    [Fact]
    public void Message_has_count() => Assert.Equal("Mốc còn 5 việc chưa xong", MilestoneRules.OpenTasksMessage(5));
}
