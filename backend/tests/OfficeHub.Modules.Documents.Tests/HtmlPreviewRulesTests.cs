using OfficeHub.Modules.Documents.Domain;

namespace OfficeHub.Modules.Documents.Tests;

/// <summary>Xem trước HTML dựng thật (script chạy trong sandbox).</summary>
public class HtmlPreviewRulesTests
{
    [Theory]
    [InlineData("Prototype.html", true)]
    [InlineData("trang.HTM", true)]
    [InlineData("ghi-chu.txt", false)]
    [InlineData("anh.svg", false)]
    [InlineData("html", false)]
    public void Only_html_extensions(string name, bool expected) => Assert.Equal(expected, DocumentRules.IsHtml(name));

    [Fact]
    public void Csp_forces_sandbox_and_blocks_network_and_forms()
    {
        var csp = DocumentRules.HtmlPreviewCsp;
        Assert.StartsWith("sandbox allow-scripts ", csp);
        Assert.DoesNotContain("allow-same-origin", csp);
        Assert.DoesNotContain("allow-top-navigation", csp);
        Assert.DoesNotContain("allow-forms", csp);
        Assert.Contains("connect-src data: blob:;", csp);
        Assert.Contains("form-action 'none'", csp);
        Assert.Contains("frame-ancestors 'self'", csp);
        Assert.Contains("frame-src data: blob:;", csp); // prototype đóng gói tự giải nén ra blob: rồi nhúng frame con
    }
}
