using OfficeHub.Modules.Projects.Domain;

namespace OfficeHub.Modules.Projects.Tests;

public class TaskColumnRulesTests
{
    private static readonly ColumnInfo Todo = new(Guid.NewGuid(), "Cần làm", 0, false, false);
    private static readonly ColumnInfo Done = new(Guid.NewGuid(), "Xong", 1, true, true);
    private static readonly List<ColumnInfo> Cols = [Todo, Done];

    [Fact]
    public void Defaults_are_four_columns_with_one_done()
    {
        var d = TaskColumnRules.Defaults(Guid.NewGuid());
        Assert.Equal(["Cần làm", "Đang làm", "Chờ review", "Xong"], d.Select(c => c.Name));
        Assert.Equal([0, 1, 2, 3], d.Select(c => c.Position));
        Assert.Single(d, c => c.IsDone && c.ApproverOnly);
        Assert.All(d, c => Assert.True(TaskColumnRules.IsValidColor(c.Color)));
    }

    [Fact]
    public void Name_rules()
    {
        Assert.NotNull(TaskColumnRules.NameError("", Cols, null));
        Assert.NotNull(TaskColumnRules.NameError(new string('a', TaskColumnRules.MaxName + 1), Cols, null));
        Assert.NotNull(TaskColumnRules.NameError("xong", Cols, null));
        Assert.Null(TaskColumnRules.NameError("Xong", Cols, Done.Id));
        Assert.Null(TaskColumnRules.NameError("QA", Cols, null));
        Assert.Equal("Chờ QA", TaskColumnRules.NormalizeName("  Chờ   QA "));
    }

    [Theory]
    [InlineData("#22c55e", true)]
    [InlineData("#22C55E", true)]
    [InlineData("22c55e", false)]
    [InlineData("#fff", false)]
    [InlineData("red", false)]
    public void Color(string c, bool ok) => Assert.Equal(ok, TaskColumnRules.IsValidColor(c));

    [Fact]
    public void Max_columns() =>
        Assert.Equal((false, true), (TaskColumnRules.AddError(TaskColumnRules.MaxColumns - 1) is not null, TaskColumnRules.AddError(TaskColumnRules.MaxColumns) is not null));

    [Fact]
    public void Keep_at_least_one_done_column()
    {
        Assert.NotNull(TaskColumnRules.UnsetDoneError(Done, false, Cols));
        Assert.Null(TaskColumnRules.UnsetDoneError(Done, true, Cols));
        Assert.Null(TaskColumnRules.UnsetDoneError(Done, false, [.. Cols, new(Guid.NewGuid(), "Lưu", 2, true, false)]));
    }

    [Fact]
    public void Delete_rules()
    {
        Assert.NotNull(TaskColumnRules.DeleteError(Done, Cols, false, null));
        Assert.NotNull(TaskColumnRules.DeleteError(Todo, [Todo], false, null));
        Assert.NotNull(TaskColumnRules.DeleteError(Todo, Cols, true, null));
        Assert.NotNull(TaskColumnRules.DeleteError(Todo, Cols, true, Todo.Id));
        Assert.NotNull(TaskColumnRules.DeleteError(Todo, Cols, true, Guid.NewGuid()));
        Assert.Null(TaskColumnRules.DeleteError(Todo, Cols, true, Done.Id));
        Assert.Null(TaskColumnRules.DeleteError(Todo, Cols, false, null));
    }

    [Fact]
    public void Reorder_must_be_permutation()
    {
        Assert.True(TaskColumnRules.IsPermutation([Done.Id, Todo.Id], Cols));
        Assert.False(TaskColumnRules.IsPermutation([Done.Id], Cols));
        Assert.False(TaskColumnRules.IsPermutation([Done.Id, Done.Id], Cols));
        Assert.False(TaskColumnRules.IsPermutation([Done.Id, Guid.NewGuid()], Cols));
    }

    [Fact]
    public void Column_guide_is_cleaned_and_validated()
    {
        Assert.Null(TaskColumnRules.CleanGuide(null));
        Assert.Null(TaskColumnRules.CleanGuide("  \r\n "));
        Assert.Equal("## Review\n1. Đọc", TaskColumnRules.CleanGuide("  ## Review\r\n1. Đọc \n"));
        Assert.Null(TaskColumnRules.GuideError(null, false));
        Assert.Null(TaskColumnRules.GuideError("", false));
        Assert.Null(TaskColumnRules.GuideError("Làm review", true));
        Assert.NotNull(TaskColumnRules.GuideError("Làm review", false));
        Assert.Null(TaskColumnRules.GuideError(new string('a', TaskColumnRules.MaxGuide) + "  ", true));
        Assert.NotNull(TaskColumnRules.GuideError(new string('a', TaskColumnRules.MaxGuide + 1), true));
    }

    [Fact]
    public void Column_guide_only_active_when_waking_followers()
    {
        Assert.Equal("x", TaskColumnRules.ActiveGuide(true, " x "));
        Assert.Null(TaskColumnRules.ActiveGuide(false, "x"));
        Assert.Null(TaskColumnRules.ActiveGuide(true, "  "));
    }
}
