using System.Text;
using AngleSharp.Dom;
using Ganss.Xss;

namespace OfficeHub.BuildingBlocks.Security;

/// <summary>
/// Làm sạch tệp HTML người dùng tải lên (biên bản / email xác nhận…) để XEM TRƯỚC (TEST-284) — dùng lại được cho tệp bình luận việc / chat.
/// Bỏ script, sự kiện <c>on*</c>, form / ô nhập, iframe / object / embed, <c>&lt;link&gt;</c> / <c>&lt;style&gt;</c>, mọi URL không phải <c>data:</c>
/// (ảnh / CSS <c>url()</c> tải từ ngoài); link <c>&lt;a href&gt;</c> bị gỡ (địa chỉ giữ ở <c>title</c>). FE vẫn phải hiện kết quả trong
/// <c>&lt;iframe sandbox srcdoc&gt;</c> không <c>allow-scripts</c> / <c>allow-same-origin</c> + CSP <c>default-src 'none'</c> — đây là lớp thứ hai.
/// Test: tests/OfficeHub.Modules.Projects.Tests/HtmlPreviewTests.cs.
/// </summary>
public static class HtmlPreview
{
    private static readonly string[] Removed =
    [
        "form", "input", "button", "select", "option", "optgroup", "textarea", "datalist", "output", "fieldset", "legend", "label",
        "iframe", "frame", "frameset", "object", "embed", "applet", "link", "style", "script", "noscript", "meta", "base", "audio", "video",
        "source", "track", "picture", "svg", "math", "title", "head",
    ];

    private static readonly HtmlSanitizer Sanitizer = Create();

    private static HtmlSanitizer Create()
    {
        var s = new HtmlSanitizer();
        foreach (var t in Removed) s.AllowedTags.Remove(t);
        // Chỉ data: (ảnh nhúng sẵn trong tệp) — http(s) / mailto… trong src, href, CSS url() đều bị gỡ
        s.AllowedSchemes.Clear();
        s.AllowedSchemes.Add("data");
        s.AllowedAttributes.Remove("action");
        s.AllowedAttributes.Remove("formaction");
        s.AllowedAttributes.Remove("srcset");
        s.KeepChildNodes = true; // thẻ bị bỏ (form, label…) vẫn giữ chữ bên trong
        s.RemovingTag += (_, e) =>
        {
            var name = e.Tag.NodeName.ToUpperInvariant();
            // Nội dung script / style / ô nhập không phải chữ đọc được → bỏ cả con (KeepChildNodes chỉ giữ con của thẻ còn lại, vd form, label)
            if (name is "SCRIPT" or "STYLE" or "NOSCRIPT" or "TEXTAREA" or "SELECT" or "IFRAME" or "OBJECT" or "SVG" or "MATH" or "TEMPLATE" or "TITLE" or "HEAD")
                while (e.Tag.FirstChild is { } c) e.Tag.RemoveChild(c);
            if (name is not ("TITLE" or "HEAD")) _removed++; // tiêu đề tab không phải nội dung nguy hiểm
        };
        s.RemovingAttribute += (_, e) =>
        {
            _removed++;
            // href http(s) / mailto bị gỡ (scheme chỉ còn data:) → ghi địa chỉ ở title để người xem biết link trỏ đâu; javascript:… thì bỏ hẳn
            if (e.Tag.NodeName == "A" && e.Attribute.Name == "href" && IsWebLink(e.Attribute.Value) && string.IsNullOrEmpty(e.Tag.GetAttribute("title")))
                e.Tag.SetAttribute("title", e.Attribute.Value);
            if (e.Tag.NodeName == "IMG" && e.Attribute.Name == "src") e.Tag.SetAttribute(BlockedMark, "1");
        };
        s.RemovingStyle += (_, _) => _removed++;
        s.RemovingAtRule += (_, _) => _removed++;
        s.PostProcessNode += (_, e) =>
        {
            if (e.Node is not IElement el) return;
            if (el.NodeName == "A")
            {
                if (el.HasAttribute("href")) _removed++; // href còn lại (data:, tương đối) cũng gỡ
                el.RemoveAttribute("href");
                el.RemoveAttribute("target");
                return;
            }
            if (el.NodeName != "IMG") return;
            var src = (el.GetAttribute("src") ?? "").TrimStart();
            if (src.StartsWith("data:", StringComparison.OrdinalIgnoreCase)) return;
            // Ảnh tải từ ngoài (src đã bị gỡ) hoặc URL tương đối (không scheme, lọt qua AllowedSchemes) → ô "đã chặn" thay cho ảnh
            if (!el.HasAttribute(BlockedMark)) _removed++;
            var box = el.Owner!.CreateElement("span");
            box.SetAttribute("data-blocked", "img");
            var alt = (el.GetAttribute("alt") ?? "").Trim();
            box.TextContent = alt.Length > 0 ? $"Ảnh \"{(alt.Length > 80 ? alt[..80] + "…" : alt)}\" từ ngoài — đã chặn" : "Ảnh từ ngoài — đã chặn";
            el.Replace(box);
        };
        return s;
    }

    private const string BlockedMark = "data-oh-blocked";

    /// <summary>Số mục bị bỏ trong lần làm sạch đang chạy (Sanitize chạy đồng bộ trên một luồng → đếm theo luồng).</summary>
    [ThreadStatic] private static int _removed;

    private static bool IsWebLink(string? url) =>
        url is not null && (url.StartsWith("https://", StringComparison.OrdinalIgnoreCase) || url.StartsWith("http://", StringComparison.OrdinalIgnoreCase)
            || url.StartsWith("mailto:", StringComparison.OrdinalIgnoreCase));

    /// <summary>HTML đã làm sạch (phần thân, không html / head). Rỗng → "".</summary>
    public static string Clean(string? html) => Sanitize(html).Html;

    /// <summary>
    /// Làm sạch + đếm số mục đã bỏ (thẻ, thuộc tính, khai báo CSS, link, ảnh ngoài — hiện "(N mục)" trên dải Chế độ an toàn).
    /// Ảnh không phải <c>data:</c> → <c>&lt;span data-blocked="img"&gt;Ảnh … — đã chặn&lt;/span&gt;</c> (FE vẽ thành ô viền đứt).
    /// </summary>
    public static (string Html, int Removed) Sanitize(string? html)
    {
        if (string.IsNullOrWhiteSpace(html)) return ("", 0);
        _removed = 0;
        try { return (Sanitizer.Sanitize(html).Trim(), _removed); }
        finally { _removed = 0; }
    }

    /// <summary>Đọc byte tệp chữ: theo BOM (UTF-8 / UTF-16), không có BOM → UTF-8 (byte lỗi thành �).</summary>
    public static string Decode(byte[] bytes)
    {
        using var reader = new StreamReader(new MemoryStream(bytes), new UTF8Encoding(false), detectEncodingFromByteOrderMarks: true);
        return reader.ReadToEnd();
    }
}
