using System.Text.RegularExpressions;
using OfficeHub.Api;

namespace OfficeHub.Architecture.Tests;

/// <summary>
/// Luật 10 (AGENTS.md): màn hình "Webhook nhận dữ liệu" (<see cref="WebhookCatalog"/>, TEST-326) phải khớp code — mọi endpoint nhận dữ liệu
/// không qua phiên đăng nhập (<c>AllowAnonymous</c>, đường <c>/internal</c>, <c>/rt/internal</c>, <c>/mcp/*</c>) được khai báo hoặc loại trừ có lý do.
/// </summary>
public partial class WebhookCatalogTests
{
    private static readonly string Src = FindSrc();

    private static IEnumerable<string> SourceFiles() => Directory.EnumerateFiles(Src, "*.cs", SearchOption.AllDirectories)
        .Where(f => !f.Contains($"{Path.DirectorySeparatorChar}bin{Path.DirectorySeparatorChar}")
                 && !f.Contains($"{Path.DirectorySeparatorChar}obj{Path.DirectorySeparatorChar}")
                 && !f.Contains($"{Path.DirectorySeparatorChar}Migrations{Path.DirectorySeparatorChar}"));

    private static string Rel(string f) => Path.GetRelativePath(Src, f).Replace(Path.DirectorySeparatorChar, '/');

    [Fact]
    public void Every_AllowAnonymous_file_is_declared_in_catalog_or_excluded()
    {
        var declared = WebhookCatalog.Items.SelectMany(w => w.Sources).Concat(WebhookCatalog.Excluded.SelectMany(x => x.Sources)).ToHashSet();
        var missing = SourceFiles()
            .Where(f => File.ReadAllText(f).Contains(".AllowAnonymous()"))
            .Select(Rel)
            .Where(f => !declared.Contains(f) && f != "OfficeHub.Api/WebhookCatalog.cs")
            .ToList();
        Assert.True(missing.Count == 0,
            "File có endpoint AllowAnonymous chưa khai trong WebhookCatalog (Items hoặc Excluded kèm lý do):\n" + string.Join("\n", missing));
    }

    [Fact]
    public void Every_internal_or_runner_route_constant_is_in_catalog()
    {
        var paths = WebhookCatalog.Items.Select(w => w.Path).ToHashSet();
        var missing = SourceFiles()
            .SelectMany(f => RouteConst().Matches(File.ReadAllText(f)).Select(m => (file: Rel(f), path: m.Groups["p"].Value)))
            .Where(x => !paths.Contains(x.path))
            .Select(x => $"{x.file}: {x.path}")
            .ToList();
        Assert.True(missing.Count == 0, "Hằng đường dẫn nhận dữ liệu chưa có trong WebhookCatalog:\n" + string.Join("\n", missing));
    }

    [Fact]
    public void Catalog_entries_point_to_existing_sources_that_map_the_route()
    {
        var errors = new List<string>();
        foreach (var w in WebhookCatalog.Items)
        {
            if (w.Sources.Count == 0) { errors.Add($"{w.Id}: thiếu Sources"); continue; }
            var texts = new List<string>();
            foreach (var s in w.Sources)
            {
                var full = Path.Combine(Src, s);
                if (File.Exists(full)) texts.Add(File.ReadAllText(full));
                else errors.Add($"{w.Id}: không thấy file {s}");
            }
            // Đoạn cuối không phải tham số (vd "members", "bot-waiting", "upload-links") phải xuất hiện trong mã nguồn khai báo.
            var segment = w.Path.Split('/', StringSplitOptions.RemoveEmptyEntries).Last(p => !p.StartsWith('{'));
            if (texts.Count > 0 && !texts.Any(t => t.Contains(segment))) errors.Add($"{w.Id}: Sources không chứa \"{segment}\"");
        }
        Assert.True(errors.Count == 0, string.Join("\n", errors));
    }

    [Fact]
    public void Catalog_is_well_formed_and_never_holds_secret_values()
    {
        var items = WebhookCatalog.Items;
        Assert.Equal(items.Count, items.Select(w => w.Id).Distinct().Count());
        Assert.Equal(items.Count, items.Select(w => $"{w.Method} {w.Path}").Distinct().Count());
        foreach (var w in items)
        {
            Assert.Contains(w.Host, new[] { "Api", "Realtime", "Mcp" });
            Assert.Contains(w.Method, new[] { "GET", "POST", "PUT", "PATCH", "DELETE" });
            Assert.StartsWith(w.Host switch { "Realtime" => "/rt/", "Mcp" => "/mcp/", _ => "/api/" }, w.Path);
            // Chỉ tên biến .env (Section__Key), không bao giờ giá trị khoá.
            Assert.All(w.AuthSettings, s => Assert.Matches(@"^[A-Za-z]+__[A-Za-z]+$", s));
        }
    }

    private static string FindSrc()
    {
        for (var d = new DirectoryInfo(AppContext.BaseDirectory); d is not null; d = d.Parent)
            if (File.Exists(Path.Combine(d.FullName, "OfficeHub.slnx"))) return Path.Combine(d.FullName, "src");
        throw new DirectoryNotFoundException("Không tìm thấy backend/src (OfficeHub.slnx)");
    }

    /// <summary><c>const string X = "/api/…/internal/…"</c>, <c>"/rt/internal/…"</c> hoặc <c>"/mcp/…"</c>.</summary>
    [GeneratedRegex("""const\s+string\s+\w+\s*=\s*"(?<p>/(?:api|rt)/(?:[^"]*/)?internal/[^"]+|/mcp/[^"]+)"\s*;""")]
    private static partial Regex RouteConst();
}
