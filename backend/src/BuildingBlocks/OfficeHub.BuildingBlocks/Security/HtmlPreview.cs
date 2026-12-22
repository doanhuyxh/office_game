using System.Text;
using AngleSharp.Dom;
using Ganss.Xss;

namespace OfficeHub.BuildingBlocks.Security;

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
        s.AllowedSchemes.Clear();
        s.AllowedSchemes.Add("data");
        s.AllowedAttributes.Remove("action");
        s.AllowedAttributes.Remove("formaction");
        s.AllowedAttributes.Remove("srcset");
        s.KeepChildNodes = true;
        s.RemovingTag += (_, e) =>
        {
            var name = e.Tag.NodeName.ToUpperInvariant();
            if (name is "SCRIPT" or "STYLE" or "NOSCRIPT" or "TEXTAREA" or "SELECT" or "IFRAME" or "OBJECT" or "SVG" or "MATH" or "TEMPLATE" or "TITLE" or "HEAD")
                while (e.Tag.FirstChild is { } c) e.Tag.RemoveChild(c);
            if (name is not ("TITLE" or "HEAD")) _removed++;
        };
        s.RemovingAttribute += (_, e) =>
        {
            _removed++;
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
                if (el.HasAttribute("href")) _removed++;
                el.RemoveAttribute("href");
                el.RemoveAttribute("target");
                return;
            }
            if (el.NodeName != "IMG") return;
            var src = (el.GetAttribute("src") ?? "").TrimStart();
            if (src.StartsWith("data:", StringComparison.OrdinalIgnoreCase)) return;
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

    [ThreadStatic] private static int _removed;

    private static bool IsWebLink(string? url) =>
        url is not null && (url.StartsWith("https://", StringComparison.OrdinalIgnoreCase) || url.StartsWith("http://", StringComparison.OrdinalIgnoreCase)
            || url.StartsWith("mailto:", StringComparison.OrdinalIgnoreCase));

    public static string Clean(string? html) => Sanitize(html).Html;

    public static (string Html, int Removed) Sanitize(string? html)
    {
        if (string.IsNullOrWhiteSpace(html)) return ("", 0);
        _removed = 0;
        try { return (Sanitizer.Sanitize(html).Trim(), _removed); }
        finally { _removed = 0; }
    }

    public static string Decode(byte[] bytes)
    {
        using var reader = new StreamReader(new MemoryStream(bytes), new UTF8Encoding(false), detectEncodingFromByteOrderMarks: true);
        return reader.ReadToEnd();
    }
}
