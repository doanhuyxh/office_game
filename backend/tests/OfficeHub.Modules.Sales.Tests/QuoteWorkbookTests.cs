using ClosedXML.Excel;
using OfficeHub.Modules.Sales.Domain;
using OfficeHub.Modules.Sales.Infrastructure;
using static OfficeHub.Modules.Sales.Domain.QuoteRules;

namespace OfficeHub.Modules.Sales.Tests;

/// <summary>Nhóm hạng mục + file Excel báo giá theo mẫu công ty (TEST-330).</summary>
public class QuoteWorkbookTests
{
    private sealed record L(string Name, string? Group);

    [Fact]
    public void Arrange_keeps_group_lines_together_in_first_appearance_order()
    {
        L[] lines = [new("a1", "Thiết kế"), new("b1", "Lập trình"), new("x", null), new("a2", " thiết  KẾ "), new("y", ""), new("b2", "Lập trình")];
        Assert.Equal(["a1", "a2", "b1", "b2", "x", "y"], Arrange(lines, l => l.Group).Select(l => l.Name));
    }

    [Fact]
    public void Sections_letter_named_groups_only()
    {
        L[] lines = [new("x", null), new("a1", "Thiết kế"), new("b1", "Lập trình"), new("a2", "Thiết kế")];
        var s = Sections(lines, l => l.Group);
        Assert.Equal([null, "A", "B"], s.Select(x => x.Letter));
        Assert.Equal([null, "Thiết kế", "Lập trình"], s.Select(x => x.Title));
        Assert.Equal(["a1", "a2"], s[1].Lines.Select(l => l.Name));
    }

    [Theory]
    [InlineData(0, "A")]
    [InlineData(25, "Z")]
    [InlineData(26, "AA")]
    [InlineData(27, "AB")]
    public void Letters_continue_past_z(int i, string letter) => Assert.Equal(letter, Letter(i));

    [Fact]
    public void Group_and_detail_length_validated()
    {
        var day = new DateOnly(2026, 12, 21);
        var errors = Validate([new("Hạng mục", null, 1, 1000, new string('g', MaxGroupLength + 1), new string('d', MaxDetailLength + 1))], 0, 0, day, day);
        Assert.Contains(errors, e => e.Message.StartsWith("Tên nhóm"));
        Assert.Contains(errors, e => e.Message.StartsWith("Mô tả chi tiết"));
    }

    [Fact]
    public void Term_lines_split_headings_and_bullets()
    {
        var t = QuoteWorkbook.TermLines("1. Thanh toán\n- Đợt 1: 50%\n\n• Đợt 2: 50%\r\n2) Bảo hành\nSửa lỗi 12 tháng");
        Assert.Equal([new(true, "1. Thanh toán"), new(false, "Đợt 1: 50%"), new(false, "Đợt 2: 50%"), new(true, "2) Bảo hành"), new(false, "Sửa lỗi 12 tháng")], t);
        Assert.Empty(QuoteWorkbook.TermLines("  \n "));
    }

    private static (Quote Q, Customer C) Sample(bool grouped, decimal discount = 0, string? terms = null)
    {
        var q = new Quote { Number = 1, Title = "Website bán tranh", IssuedOn = new(2026, 12, 21), ValidUntil = new(2027, 1, 20), VatRate = 8, DiscountPercent = discount, Terms = terms };
        (string D, string? G, decimal Qty, long P)[] rows =
            [("Khảo sát", "Phân tích & thiết kế", 1, 500_000), ("UI/UX", "Phân tích & thiết kế", 1, 2_000_000), ("Trang chủ", "Frontend", 1.5m, 1_000_000)];
        var i = 0;
        foreach (var (d, g, qty, p) in rows)
            q.Lines.Add(new QuoteLine { Order = ++i, Description = d, Group = grouped ? g : null, Detail = $"Mô tả {d}", Unit = "Gói", Quantity = qty, UnitPrice = p,
                Amount = LineAmount(qty, p) });
        var t = Totals(q.Lines.Select(l => new QuoteLineInput(l.Description, l.Unit, l.Quantity, l.UnitPrice)), discount, 8);
        (q.Subtotal, q.Discount, q.BeforeTax, q.Vat, q.Total) = (t.Subtotal, t.Discount, t.BeforeTax, t.Vat, t.Total);
        return (q, new Customer { Name = "Anh Dũng – Cửa hàng tranh" });
    }

    private static XLWorkbook Open(byte[] bytes) => new(new MemoryStream(bytes));

    private static IXLCell Find(IXLWorksheet ws, string text) => ws.CellsUsed().First(c => c.GetString() == text);

    [Fact]
    public void Grouped_quote_has_sections_subtotals_and_matching_total()
    {
        var (q, c) = Sample(grouped: true);
        using var wb = Open(QuoteWorkbook.Render(q, c, null, "Trần B"));
        var ws = wb.Worksheet(QuoteWorkbook.MainSheet);
        Assert.Equal("A", Find(ws, "PHÂN TÍCH & THIẾT KẾ").CellLeft().GetString());
        Assert.Equal("B", Find(ws, "FRONTEND").CellLeft().GetString());
        Assert.Equal(2_500_000, ws.Cell(Find(ws, "Cộng mục A").Address.RowNumber, 7).GetDouble());
        Assert.Equal(1_500_000, ws.Cell(Find(ws, "Cộng mục B").Address.RowNumber, 7).GetDouble());
        Assert.Equal(q.Subtotal, ws.Cell(Find(ws, "TỔNG CHI PHÍ (A → B)").Address.RowNumber, 7).GetDouble());
        Assert.Equal(q.Total, ws.Cell(Find(ws, "TỔNG GIÁ TRỊ HỢP ĐỒNG").Address.RowNumber, 7).GetDouble());
        Assert.Equal("Mô tả UI/UX", Find(ws, "UI/UX").CellRight().GetString());
        Assert.False(wb.TryGetWorksheet(QuoteWorkbook.TermsSheet, out _));
    }

    [Fact]
    public void Flat_quote_with_discount_matches_backend_totals_and_lists_terms()
    {
        var (q, c) = Sample(grouped: false, discount: 12.5m, terms: "1. Thanh toán\n- Tạm ứng 50%");
        using var wb = Open(QuoteWorkbook.Render(q, c, null, "Trần B"));
        var ws = wb.Worksheet(QuoteWorkbook.MainSheet);
        Assert.DoesNotContain(ws.CellsUsed(), x => x.GetString().StartsWith("Cộng mục"));
        Assert.Equal(q.Subtotal, ws.Cell(Find(ws, "CỘNG").Address.RowNumber, 7).GetDouble());
        Assert.Equal(q.Discount, ws.Cell(Find(ws, "Tiền chiết khấu").Address.RowNumber, 7).GetDouble());
        Assert.Equal(q.Vat, ws.Cell(Find(ws, "Tiền thuế VAT").Address.RowNumber, 7).GetDouble());
        Assert.Equal(q.Total, ws.Cell(Find(ws, "TỔNG GIÁ TRỊ HỢP ĐỒNG").Address.RowNumber, 7).GetDouble());
        var terms = wb.Worksheet(QuoteWorkbook.TermsSheet);
        Assert.Equal("Tạm ứng 50%", Find(terms, "Tạm ứng 50%").GetString());
    }

    [Fact]
    public void Mixed_ungrouped_and_grouped_lines_total_counts_each_line_once()
    {
        var (q, c) = Sample(grouped: true);
        q.Lines[2].Group = null;
        using var wb = Open(QuoteWorkbook.Render(q, c, null, "Trần B"));
        var ws = wb.Worksheet(QuoteWorkbook.MainSheet);
        Assert.Equal(q.Subtotal, ws.Cell(Find(ws, "TỔNG CHI PHÍ").Address.RowNumber, 7).GetDouble());
    }
}
