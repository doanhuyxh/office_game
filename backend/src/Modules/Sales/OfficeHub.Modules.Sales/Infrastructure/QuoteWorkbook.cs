using System.Text.RegularExpressions;
using ClosedXML.Excel;
using OfficeHub.Modules.Sales.Domain;

namespace OfficeHub.Modules.Sales.Infrastructure;

/// <summary>
/// Báo giá dạng Excel — bố cục cố định theo mẫu báo giá của công ty (TEST-330): thông tin chung, bảng STT / Hạng mục / Mô tả chi tiết / ĐVT / SL /
/// Đơn giá / Thành tiền chia mục A, B… theo nhóm (<see cref="QuoteRules.Sections{T}"/>) kèm "Cộng mục", rồi tổng, chiết khấu (nếu có), VAT, tổng giá trị.
/// Thành tiền / cộng / thuế là công thức (ROUND như <see cref="QuoteRules"/>) để khách sửa SL / đơn giá / VAT là tự tính lại. Sheet "Điều khoản" từ
/// <see cref="Quote.Terms"/>. Không có sheet tiến độ / chi phí duy trì (chủ dự án chốt).
/// </summary>
public static partial class QuoteWorkbook
{
    private const string Font = "Arial";
    private const string MoneyFormat = "#,##0;(#,##0);\"-\"";
    private static readonly XLColor Navy = XLColor.FromHtml("#1F3864");
    private static readonly XLColor SectionFill = XLColor.FromHtml("#D9E1F2");
    private static readonly XLColor TotalFill = XLColor.FromHtml("#FFF2CC");
    private static readonly XLColor GrandFill = XLColor.FromHtml("#F4B084");
    private static readonly XLColor InputFont = XLColor.FromHtml("#0000FF");
    private static readonly XLColor InputFill = XLColor.FromHtml("#FFFF00");
    private static readonly XLColor Border = XLColor.FromHtml("#BFBFBF");

    public const string MainSheet = "Báo giá chi tiết";
    public const string TermsSheet = "Điều khoản";

    public static byte[] Render(Quote q, Customer c, Contact? contact, string ownerName)
    {
        using var wb = new XLWorkbook();
        wb.Style.Font.FontName = Font;
        wb.Style.Font.FontSize = 10;
        Main(wb.AddWorksheet(MainSheet), q, c, contact, ownerName);
        if (TermLines(q.Terms) is { Count: > 0 } terms) Terms(wb.AddWorksheet(TermsSheet), terms);
        wb.FullCalculationOnLoad = true;
        using var ms = new MemoryStream();
        // Lưu kèm giá trị đã tính của công thức: xem nhanh trên Zalo / điện thoại / Quick Look không tự tính; Excel vẫn tính lại khi mở.
        wb.SaveAs(ms, new SaveOptions { EvaluateFormulasBeforeSaving = true });
        return ms.ToArray();
    }

    private static void Main(IXLWorksheet ws, Quote q, Customer c, Contact? contact, string ownerName)
    {
        double[] widths = [6, 36, 70, 10, 8, 15, 16];
        for (var i = 0; i < widths.Length; i++) ws.Column(i + 1).Width = widths[i];

        var title = ws.Range(1, 1, 1, 7).Merge();
        title.FirstCell().Value = $"BÁO GIÁ {q.Title.ToUpper(System.Globalization.CultureInfo.GetCultureInfo("vi-VN"))}";
        title.Style.Font.Bold = true;
        title.Style.Font.FontSize = 16;
        title.Style.Font.FontColor = Navy;
        title.Style.Alignment.WrapText = true;
        ws.Row(1).Height = 24;

        var info = new List<(string Label, string Value)> { ("Số báo giá:", QuoteRules.Code(q.Number, q.Version)), ("Khách hàng:", c.Name) };
        if (contact is not null) info.Add(("Người liên hệ:", contact.Title is { Length: > 0 } t ? $"{contact.Name} ({t})" : contact.Name));
        if (!string.IsNullOrWhiteSpace(c.TaxCode)) info.Add(("Mã số thuế:", c.TaxCode));
        if (!string.IsNullOrWhiteSpace(c.Address)) info.Add(("Địa chỉ:", c.Address));
        var reach = string.Join(" · ", new[] { OfficeHub.BuildingBlocks.Text.PhoneFormat.Display(c.Phone), c.Email }.Where(x => !string.IsNullOrWhiteSpace(x)));
        if (reach.Length > 0) info.Add(("Điện thoại / Email:", reach));
        info.Add(("Người phụ trách:", ownerName));
        info.Add(("Ngày báo giá:", $"{q.IssuedOn:dd/MM/yyyy}"));
        info.Add(("Hiệu lực đến:", $"{q.ValidUntil:dd/MM/yyyy}"));
        if (!string.IsNullOrWhiteSpace(q.Note)) info.Add(("Ghi chú:", q.Note));

        var r = 3;
        foreach (var (label, value) in info)
        {
            var l = ws.Range(r, 1, r, 2).Merge();
            l.FirstCell().Value = label;
            l.Style.Font.Bold = true;
            l.Style.Alignment.Vertical = XLAlignmentVerticalValues.Top;
            var v = ws.Range(r, 3, r, 7).Merge();
            v.FirstCell().Value = value;
            v.Style.Alignment.WrapText = true;
            v.Style.Alignment.Vertical = XLAlignmentVerticalValues.Top;
            if (value.Length > 110 || value.Contains('\n')) ws.Row(r).Height = 15 * Math.Min(6, Math.Max(value.Split('\n').Length, value.Length / 110 + 1));
            r++;
        }

        r++;
        var headRow = r;
        string[] head = ["STT", "Hạng mục", "Mô tả chi tiết", "ĐVT", "SL", "Đơn giá (VNĐ)", "Thành tiền (VNĐ)"];
        for (var i = 0; i < head.Length; i++) ws.Cell(r, i + 1).Value = head[i];
        var h = ws.Range(r, 1, r, 7);
        h.Style.Font.Bold = true;
        h.Style.Font.FontColor = XLColor.White;
        h.Style.Fill.BackgroundColor = Navy;
        h.Style.Alignment.Horizontal = XLAlignmentHorizontalValues.Center;
        h.Style.Alignment.Vertical = XLAlignmentVerticalValues.Center;
        h.Style.Alignment.WrapText = true;
        Bordered(h);
        ws.Row(r).Height = 26;
        r++;

        var sections = QuoteRules.Sections(q.Lines.OrderBy(l => l.Order), l => l.Group);
        var grouped = sections.Any(s => s.Title is not null);
        var subtotalCells = new List<string>();
        var firstItem = r;
        var stt = 0;
        foreach (var s in sections)
        {
            if (s.Title is not null)
            {
                ws.Cell(r, 1).Value = s.Letter;
                var t = ws.Range(r, 2, r, 6).Merge();
                t.FirstCell().Value = s.Title.ToUpper(System.Globalization.CultureInfo.GetCultureInfo("vi-VN"));
                var row = ws.Range(r, 1, r, 7);
                row.Style.Font.Bold = true;
                row.Style.Fill.BackgroundColor = SectionFill;
                Bordered(row);
                r++;
                stt = 0;
            }
            var start = r;
            foreach (var l in s.Lines)
            {
                ws.Cell(r, 1).Value = ++stt;
                ws.Cell(r, 2).Value = l.Description;
                ws.Cell(r, 3).Value = l.Detail ?? "";
                ws.Cell(r, 4).Value = l.Unit ?? "";
                ws.Cell(r, 5).Value = l.Quantity;
                ws.Cell(r, 6).Value = l.UnitPrice;
                ws.Cell(r, 7).FormulaA1 = $"ROUND(E{r}*F{r},0)";
                var row = ws.Range(r, 1, r, 7);
                row.Style.Alignment.Vertical = XLAlignmentVerticalValues.Top;
                row.Style.Alignment.WrapText = true;
                Bordered(row);
                ws.Cell(r, 1).Style.Alignment.Horizontal = XLAlignmentHorizontalValues.Center;
                ws.Cell(r, 2).Style.Font.Bold = true;
                ws.Cell(r, 4).Style.Alignment.Horizontal = XLAlignmentHorizontalValues.Center;
                ws.Cell(r, 5).Style.Alignment.Horizontal = XLAlignmentHorizontalValues.Center;
                ws.Range(r, 5, r, 6).Style.Font.FontColor = InputFont;
                ws.Range(r, 6, r, 7).Style.NumberFormat.Format = MoneyFormat;
                r++;
            }
            if (s.Title is not null)
            {
                var label = ws.Range(r, 2, r, 6).Merge();
                label.FirstCell().Value = $"Cộng mục {s.Letter}";
                ws.Cell(r, 7).FormulaA1 = $"SUM(G{start}:G{r - 1})";
                subtotalCells.Add($"G{r}");
                var row = ws.Range(r, 1, r, 7);
                row.Style.Font.Bold = true;
                row.Style.Font.Italic = true;
                Bordered(row);
                ws.Cell(r, 7).Style.NumberFormat.Format = MoneyFormat;
                r++;
            }
        }

        r++;
        var lastLetter = sections.LastOrDefault(s => s.Letter is not null)?.Letter;
        var sumLabel = !grouped ? "CỘNG" : subtotalCells.Count == 1 ? "TỔNG CHI PHÍ" : $"TỔNG CHI PHÍ (A → {lastLetter})";
        // Toàn nhóm → cộng các "Cộng mục"; có dòng không nhóm lẫn vào → SUM cả bảng trừ các "Cộng mục" (đã nằm trong vùng SUM).
        var sumFormula = grouped && sections.All(s => s.Title is not null)
            ? string.Join("+", subtotalCells)
            : grouped ? $"SUM(G{firstItem}:G{r - 2})-({string.Join("+", subtotalCells)})" : $"SUM(G{firstItem}:G{r - 2})";
        var sumRow = TotalRow(ws, r++, sumLabel, sumFormula, TotalFill, bold: true);
        var beforeRow = sumRow;
        if (q.DiscountPercent > 0)
        {
            var pct = InputRow(ws, r++, "Chiết khấu (%)", (double)(q.DiscountPercent / 100m), decimal.Truncate(q.DiscountPercent) == q.DiscountPercent ? "0%" : "0.00%");
            var disc = TotalRow(ws, r++, "Tiền chiết khấu", $"ROUND(G{sumRow}*G{pct},0)", null, bold: false);
            beforeRow = TotalRow(ws, r++, "Thành tiền trước thuế", $"G{sumRow}-G{disc}", null, bold: true);
        }
        var vat = InputRow(ws, r++, "Thuế VAT (%)", q.VatRate / 100d, "0%");
        var vatAmount = TotalRow(ws, r++, "Tiền thuế VAT", $"ROUND(G{beforeRow}*G{vat},0)", null, bold: false);
        var grand = TotalRow(ws, r, "TỔNG GIÁ TRỊ HỢP ĐỒNG", $"G{beforeRow}+G{vatAmount}", GrandFill, bold: true);
        ws.Range(grand, 2, grand, 7).Style.Font.FontSize = 11;

        ws.SheetView.FreezeRows(headRow);
        ws.PageSetup.PageOrientation = XLPageOrientation.Landscape;
        ws.PageSetup.FitToPages(1, 0);
        ws.PageSetup.SetRowsToRepeatAtTop(headRow, headRow);
    }

    private static int TotalRow(IXLWorksheet ws, int r, string label, string formula, XLColor? fill, bool bold)
    {
        ws.Range(r, 2, r, 6).Merge().FirstCell().Value = label;
        ws.Cell(r, 7).FormulaA1 = formula;
        ws.Cell(r, 7).Style.NumberFormat.Format = MoneyFormat;
        ws.Cell(r, 7).Style.Alignment.Horizontal = XLAlignmentHorizontalValues.Right;
        var row = ws.Range(r, 2, r, 7);
        row.Style.Font.Bold = bold;
        if (fill is not null) row.Style.Fill.BackgroundColor = fill;
        Bordered(row);
        return r;
    }

    private static int InputRow(IXLWorksheet ws, int r, string label, double value, string format)
    {
        ws.Range(r, 2, r, 6).Merge().FirstCell().Value = label;
        var cell = ws.Cell(r, 7);
        cell.Value = value;
        cell.Style.NumberFormat.Format = format;
        cell.Style.Alignment.Horizontal = XLAlignmentHorizontalValues.Right;
        cell.Style.Font.FontColor = InputFont;
        cell.Style.Fill.BackgroundColor = InputFill;
        Bordered(ws.Range(r, 2, r, 7));
        return r;
    }

    private static void Bordered(IXLRange range)
    {
        range.Style.Border.OutsideBorder = XLBorderStyleValues.Thin;
        range.Style.Border.InsideBorder = XLBorderStyleValues.Thin;
        range.Style.Border.OutsideBorderColor = Border;
        range.Style.Border.InsideBorderColor = Border;
    }

    /// <summary>Một dòng điều khoản: tiêu đề mục ("1. Thanh toán") hoặc gạch đầu dòng.</summary>
    public sealed record TermLine(bool Heading, string Text);

    /// <summary>Tách điều khoản theo dòng: dòng "1. …" / "2) …" là tiêu đề; dòng khác là gạch đầu dòng (bỏ ký hiệu -, *, • ở đầu). Bỏ dòng trống.</summary>
    public static List<TermLine> TermLines(string? terms) =>
        string.IsNullOrWhiteSpace(terms) ? [] : terms.Split('\n').Select(x => x.Trim()).Where(x => x.Length > 0)
            .Select(x => HeadingRe().IsMatch(x) ? new TermLine(true, x) : new TermLine(false, x.TrimStart('-', '*', '•', '+', ' ').Trim()))
            .Where(x => x.Text.Length > 0).ToList();

    [GeneratedRegex(@"^\d{1,2}[.)]\s")]
    private static partial Regex HeadingRe();

    private static void Terms(IXLWorksheet ws, List<TermLine> lines)
    {
        ws.Column(1).Width = 6;
        ws.Column(2).Width = 110;
        var title = ws.Cell(1, 1);
        title.Value = "ĐIỀU KHOẢN & GHI CHÚ";
        title.Style.Font.Bold = true;
        title.Style.Font.FontSize = 16;
        title.Style.Font.FontColor = Navy;
        var r = 3;
        foreach (var l in lines)
        {
            if (l.Heading)
            {
                if (r > 3) r++;
                ws.Cell(r, 1).Value = l.Text;
                ws.Cell(r, 1).Style.Font.Bold = true;
                ws.Cell(r, 1).Style.Font.FontSize = 11;
                ws.Cell(r, 1).Style.Font.FontColor = Navy;
            }
            else
            {
                ws.Cell(r, 1).Value = "•";
                ws.Cell(r, 1).Style.Alignment.Horizontal = XLAlignmentHorizontalValues.Right;
                ws.Cell(r, 2).Value = l.Text;
                ws.Range(r, 1, r, 2).Style.Alignment.Vertical = XLAlignmentVerticalValues.Top;
                ws.Cell(r, 2).Style.Alignment.WrapText = true;
            }
            r++;
        }
        ws.PageSetup.PageOrientation = XLPageOrientation.Landscape;
        ws.PageSetup.FitToPages(1, 0);
    }
}
