using PdfSharp.Drawing;
using PdfSharp.Pdf;
using PdfSharp.Pdf.IO;
using OfficeHub.Modules.LaborContracts.Domain;

namespace OfficeHub.Modules.LaborContracts.Tests;

public class PdfSignerTests
{
    private static readonly byte[] Png = Convert.FromBase64String("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==");

    private static byte[] OnePagePdf()
    {
        PdfSigner.EnsureFonts();
        var doc = new PdfDocument();
        var p = doc.AddPage();
        using (var g = XGraphics.FromPdfPage(p)) g.DrawString("HỢP ĐỒNG LAO ĐỘNG — nội dung thử", new XFont("Noto Sans", 14), XBrushes.Black, 60, 80);
        using var ms = new MemoryStream();
        doc.Save(ms);
        return ms.ToArray();
    }

    [Fact]
    public void Stamp_adds_certificate_page_and_keeps_original_pages()
    {
        var stamp = new SignStamp("HĐ-01", "Nguyễn Văn An", "NV012", "an.nguyen@congty.vn", new DateTimeOffset(2026, 11, 6, 3, 15, 0, TimeSpan.Zero),
            TimeZoneInfo.FindSystemTimeZoneById("Asia/Ho_Chi_Minh"), "203.0.113.5", "Mozilla/5.0 (iPhone)", new string('a', 64), Guid.NewGuid(), "email");
        var signed = PdfSigner.Stamp(OnePagePdf(), Png, stamp);
        using var doc = PdfReader.Open(new MemoryStream(signed), PdfDocumentOpenMode.Import);
        Assert.Equal(2, doc.PageCount);
        if (Environment.GetEnvironmentVariable("DUMP_SIGNED_PDF") is { Length: > 0 } path) File.WriteAllBytes(path, signed);
    }

    private static readonly SignStamp Blank = new("x", "x", "x", null, DateTimeOffset.UnixEpoch, TimeZoneInfo.Utc, null, null, "", Guid.Empty, "email");

    [Theory]
    [InlineData("garbage")]
    [InlineData("truncated")]
    [InlineData("header-only")]
    [InlineData("no-root")]
    [InlineData("no-kids")]
    [InlineData("not-pdf")]
    [InlineData("empty")]
    [InlineData("bad-startxref")]
    public void Broken_pdf_is_rejected_cleanly(string kind)
    {
        var e = Assert.Throws<InvalidDataException>(() => PdfSigner.Stamp(BrokenPdf.Make(kind), Png, Blank));
        Assert.NotNull(e.InnerException);
    }

    [Fact]
    public void Minimal_pdf_can_be_signed() => Assert.NotEmpty(PdfSigner.Stamp(BrokenPdf.Make("valid"), Png, Blank));

    [Fact]
    public void Broken_signature_image_is_not_reported_as_a_broken_pdf()
    {
        byte[] corrupt = [0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A, .. new byte[200]];
        var e = Record.Exception(() => PdfSigner.Stamp(OnePagePdf(), corrupt, Blank));
        Assert.NotNull(e);
        Assert.DoesNotContain("PDF (file hỏng", e.Message);
    }

    [Theory]
    [InlineData("an.nguyen@congty.vn", "a••••••@congty.vn")]
    [InlineData("ab@x.vn", "a•@x.vn")]
    public void Masks_email(string email, string expected) => Assert.Equal(expected, PdfSigner.Mask(email));
}
