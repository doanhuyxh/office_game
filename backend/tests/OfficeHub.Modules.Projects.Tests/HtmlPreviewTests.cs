using System.Text;
using OfficeHub.BuildingBlocks.Security;

namespace OfficeHub.Modules.Projects.Tests;

/// <summary>TEST-284: làm sạch tệp HTML (biên bản / email xác nhận) trước khi xem trước — không script, sự kiện, khung nhúng, tài nguyên ngoài.</summary>
public class HtmlPreviewTests
{
    [Fact]
    public void Removes_script_with_its_content()
    {
        var html = HtmlPreview.Clean("<p>Biên bản</p><script>alert(1)</script>");
        Assert.DoesNotContain("<script", html, StringComparison.OrdinalIgnoreCase);
        Assert.DoesNotContain("alert", html);
        Assert.Contains("Biên bản", html);
    }

    [Fact]
    public void Removes_event_handlers_and_external_images()
    {
        var html = HtmlPreview.Clean("<img src=x onerror=\"alert(1)\"><img src=\"https://evil.example/t.png\"><p onclick=\"x()\">Ok</p>");
        Assert.DoesNotContain("onerror", html, StringComparison.OrdinalIgnoreCase);
        Assert.DoesNotContain("onclick", html, StringComparison.OrdinalIgnoreCase);
        Assert.DoesNotContain("evil.example/t.png\"", html.Replace("title=\"https://evil.example/t.png\"", ""));
        Assert.Contains("Ok", html);
    }

    [Fact]
    public void Keeps_embedded_data_images()
    {
        const string png = "data:image/png;base64,iVBORw0KGgo=";
        Assert.Contains(png, HtmlPreview.Clean($"<img src=\"{png}\" alt=\"chu ky\">"));
    }

    [Theory]
    [InlineData("<iframe src=\"https://evil.example\"></iframe>", "iframe")]
    [InlineData("<object data=\"x.swf\"></object><embed src=\"x.swf\">", "x.swf")]
    [InlineData("<link rel=\"stylesheet\" href=\"http://evil.example/a.css\">", "evil.example")]
    [InlineData("<style>body{background:url(http://evil.example/b.png)}</style>", "evil.example")]
    [InlineData("<div style=\"background:url(http://evil.example/c.png)\">x</div>", "evil.example")]
    [InlineData("<form action=\"https://evil.example\"><input name=p><button>Gửi</button></form>", "<form")]
    [InlineData("<form action=\"https://evil.example\"><input name=p><button>Gửi</button></form>", "<input")]
    [InlineData("<svg><script>alert(1)</script></svg>", "alert")]
    [InlineData("<a href=\"javascript:alert(1)\">x</a>", "href")]
    [InlineData("<meta http-equiv=\"refresh\" content=\"0;url=https://evil.example\">", "refresh")]
    [InlineData("<base href=\"https://evil.example/\">", "<base")]
    public void Removes_frames_forms_and_external_resources(string input, string forbidden) =>
        Assert.DoesNotContain(forbidden, HtmlPreview.Clean(input), StringComparison.OrdinalIgnoreCase);

    [Fact]
    public void Links_lose_href_but_keep_text_and_target_in_title()
    {
        var html = HtmlPreview.Clean("<a href=\"https://khach.vn/xac-nhan\">Xác nhận</a>");
        Assert.DoesNotContain("href", html);
        Assert.Contains("Xác nhận", html);
        Assert.Contains("title=\"https://khach.vn/xac-nhan\"", html);
    }

    [Fact]
    public void Javascript_link_is_dropped_without_title()
    {
        var html = HtmlPreview.Clean("<a href=\"javascript:alert(3)\">bấm</a>");
        Assert.DoesNotContain("javascript", html, StringComparison.OrdinalIgnoreCase);
        Assert.Contains("bấm", html);
    }

    [Theory]
    [InlineData("<img src=\"x\" alt=\"a\">")]
    [InlineData("<img src=\"/api/auth/logout\">")]
    [InlineData("<img src=\"//evil.example/t.gif\">")]
    public void Relative_image_urls_are_removed(string input) => Assert.DoesNotContain("src=", HtmlPreview.Clean(input));

    [Fact]
    public void External_images_become_blocked_placeholders_with_alt()
    {
        var html = HtmlPreview.Clean("<img src=\"https://cdn.khach.vn/logo.png\" alt=\"Logo khách\"><img src=\"x\">");
        Assert.DoesNotContain("<img", html);
        Assert.Contains("<span data-blocked=\"img\">Ảnh \"Logo khách\" từ ngoài — đã chặn</span>", html.Replace("&quot;", "\""));
        Assert.Contains("<span data-blocked=\"img\">Ảnh từ ngoài — đã chặn</span>", html);
    }

    [Fact]
    public void Counts_removed_items()
    {
        // script (1) + onerror (1) + ảnh ngoài (1) + iframe (1) + link href ngoài (1)
        var (html, removed) = HtmlPreview.Sanitize("<p>Ok</p><script>alert(1)</script><img src=\"data:image/png;base64,iVBORw0KGgo=\" onerror=\"x()\">"
            + "<img src=\"https://evil.example/t.gif\"><iframe src=\"https://evil.example\"></iframe><a href=\"https://khach.vn\">Link</a>");
        Assert.Contains("Ok", html);
        Assert.Equal(5, removed);
        Assert.Equal(0, HtmlPreview.Sanitize("<p>Không có gì để bỏ</p>").Removed);
        Assert.Equal(0, HtmlPreview.Sanitize("<html><head><title>Tab</title></head><body><p>x</p></body></html>").Removed); // tiêu đề tab không tính
    }

    [Fact]
    public void Document_title_and_head_are_not_shown_as_text()
    {
        var html = HtmlPreview.Clean("<html><head><title>Tiêu đề tab</title></head><body><p>Nội dung</p></body></html>");
        Assert.DoesNotContain("Tiêu đề tab", html);
        Assert.Contains("Nội dung", html);
    }

    [Fact]
    public void Keeps_basic_formatting_and_tables()
    {
        var html = HtmlPreview.Clean("<h1>Biên bản</h1><table><tr><td style=\"color: red\">Đạt</td></tr></table><b>Ký</b>");
        Assert.Contains("<h1>", html);
        Assert.Contains("<td style=\"color:", html); // CSS giữ (đã lọc url ngoài)
        Assert.Contains("Đạt</td>", html);
        Assert.Contains("<b>Ký</b>", html);
    }

    [Fact]
    public void Decode_reads_utf8_with_or_without_bom_and_utf16()
    {
        Assert.Equal("Nghiệm thu", HtmlPreview.Decode(Encoding.UTF8.GetBytes("Nghiệm thu")));
        Assert.Equal("Nghiệm thu", HtmlPreview.Decode([.. Encoding.UTF8.GetPreamble(), .. Encoding.UTF8.GetBytes("Nghiệm thu")]));
        Assert.Equal("Nghiệm thu", HtmlPreview.Decode([.. Encoding.Unicode.GetPreamble(), .. Encoding.Unicode.GetBytes("Nghiệm thu")]));
    }
}
