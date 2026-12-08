using OfficeHub.Modules.Projects.Domain;

namespace OfficeHub.Modules.Projects.Tests;

/// <summary>TEST-278: huỷ nghiệm thu nối dòng lý do vào ghi chú, luôn ≤ 1000 ký tự và dòng huỷ không bị cắt mất.</summary>
public class MilestoneUnacceptRulesTests
{
    private static readonly DateOnly On = new(2026, 12, 8);

    [Fact]
    public void Empty_note_gets_only_the_unaccept_line() =>
        Assert.Equal("(Huỷ nghiệm thu 08/12/2026: Bấm nhầm)", MilestoneRules.UnacceptNote(null, On, "Bấm nhầm"));

    [Fact]
    public void Existing_note_is_kept_above_the_unaccept_line() =>
        Assert.Equal("Biên bản số 1\n(Huỷ nghiệm thu 08/12/2026: Bấm nhầm)", MilestoneRules.UnacceptNote("Biên bản số 1", On, "Bấm nhầm"));

    [Fact]
    public void Long_note_is_trimmed_so_the_line_survives()
    {
        var reason = new string('r', MilestoneRules.MaxUnacceptReason);
        var result = MilestoneRules.UnacceptNote(new string('n', MilestoneRules.MaxNote), On, reason);
        Assert.Equal(MilestoneRules.MaxNote, result.Length);
        Assert.EndsWith($"(Huỷ nghiệm thu 08/12/2026: {reason})", result);
        Assert.StartsWith("nnn", result);
    }
}
