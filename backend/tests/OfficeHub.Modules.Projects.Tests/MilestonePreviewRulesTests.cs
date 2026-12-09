using OfficeHub.Modules.Projects.Domain;

namespace OfficeHub.Modules.Projects.Tests;

/// <summary>TEST-284: xem trước tệp nghiệm thu mốc — loại xem theo đuôi tệp, nội dung /content chỉ cho pdf / docx / html / chữ thuần ≤ 2 MB.</summary>
public class MilestonePreviewRulesTests
{
    [Theory]
    [InlineData("anh.jpg", "image")]
    [InlineData("ANH.PNG", "image")]
    [InlineData("anh.webp", "image")]
    [InlineData("anh.gif", "image")]
    [InlineData("bien-ban.pdf", "pdf")]
    [InlineData("Bien Ban.PDF", "pdf")]
    [InlineData("bien-ban.docx", "docx")]
    [InlineData("email.html", "html")]
    [InlineData("email.HTM", "html")]
    [InlineData("ghi-chu.txt", "text")]
    [InlineData("so-lieu.csv", "text")]
    [InlineData("README.md", "text")]
    [InlineData("cu.doc", "none")]
    [InlineData("bang.xlsx", "none")]
    [InlineData("slide.pptx", "none")]
    [InlineData("hinh.svg", "none")]
    [InlineData("anh.heic", "none")]
    [InlineData("du-lieu.json", "none")]
    [InlineData("nen.zip", "none")]
    [InlineData("khong-duoi", "none")]
    public void Preview_kind_by_extension(string fileName, string kind) => Assert.Equal(kind, MilestoneFileRules.PreviewKind(fileName));

    [Theory]
    [InlineData("pdf", 25L * 1024 * 1024)]
    [InlineData("docx", 25L * 1024 * 1024)]
    [InlineData("html", 2L * 1024 * 1024)]
    [InlineData("text", 2L * 1024 * 1024)]
    public void Content_allowed(string kind, long size) => Assert.Null(MilestoneFileRules.ContentError(kind, size));

    [Theory]
    [InlineData("html")]
    [InlineData("text")]
    public void Content_too_large_over_two_mb(string kind) =>
        Assert.Equal("Tệp quá lớn để xem trước — tải về", MilestoneFileRules.ContentError(kind, 2L * 1024 * 1024 + 1));

    [Theory]
    [InlineData("none")]
    [InlineData("image")]
    public void Content_rejected_for_none_and_image(string kind) =>
        Assert.Equal(MilestoneFileRules.NoPreview, MilestoneFileRules.ContentError(kind, 10));
}
