using OfficeHub.Modules.Sales.Domain;
using OfficeHub.Modules.Sales.Infrastructure;

namespace OfficeHub.Modules.Sales.Tests;

/// <summary>TEST-278: huỷ nghiệm thu mốc — chặn khi đợt đã có tiền thu, chỉ trả lại hạn cũ khi kế toán chưa sửa hạn sau nghiệm thu.</summary>
public class MilestoneUnacceptTests
{
    private static readonly DateOnly Accepted = new(2026, 12, 8);
    private static readonly DateOnly Old = new(2026, 12, 31);

    [Theory]
    [InlineData(0, false)]
    [InlineData(1, true)]
    [InlineData(50_000_000, true)]
    public void Blocked_when_any_money_collected(long collected, bool blocked) => Assert.Equal(blocked, SalesRules.UnacceptBlocked(collected));

    [Fact]
    public void Restores_old_due_when_still_on_accept_date() => Assert.Equal(Old, SalesRules.DueAfterUnaccept(Accepted, Accepted, Old));

    [Fact]
    public void Keeps_due_edited_by_accountant() => Assert.Null(SalesRules.DueAfterUnaccept(new DateOnly(2026, 12, 20), Accepted, Old));

    [Fact]
    public void Keeps_due_when_accept_did_not_move_it() => Assert.Null(SalesRules.DueAfterUnaccept(Accepted, Accepted, null));

    [Fact]
    public void Notice_contains_reason_and_due() =>
        Assert.Equal("Dự án P1 · Web huỷ nghiệm thu. Đợt thu \"Đợt 1\" hạn 31/12/2026. Lý do: Bấm nhầm",
            SalesContractsLookup.UnacceptedBody("P1 · Web", "Đợt 1", Old, "Bấm nhầm"));
}
