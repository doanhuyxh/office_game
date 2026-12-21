using System.Text.Json;
using OfficeHub.Modules.Identity.Domain;

namespace OfficeHub.Modules.Identity.Tests;

public class PreferenceRulesTests
{
    private static ThemePreference? Norm(string json, out Dictionary<string, string> errors)
    {
        using var doc = JsonDocument.Parse(json);
        return PreferenceRules.NormalizeTheme(doc.RootElement.Clone(), out errors);
    }

    private const string Seeds = """{ "primary": "#BE185D", "surface": "#be185d", "tint": 2, "radius": 0.625 }""";

    [Fact]
    public void Preset_palette_without_custom_is_accepted()
    {
        var t = Norm("""{ "mode": "dark", "palette": "rose", "custom": null }""", out var e);
        Assert.Empty(e);
        Assert.Equal(new ThemePreference("dark", "rose", null), t);
    }

    [Fact]
    public void Custom_seeds_are_normalized_like_the_frontend()
    {
        var t = Norm($$"""{ "mode": "system", "palette": "custom", "custom": { "name": "  Của tôi\u0007 ", "seeds": {{Seeds}} }, "extra": 1 }""", out var e);
        Assert.Empty(e);
        Assert.Equal("custom", t!.Palette);
        Assert.Equal("Của tôi", t.Custom!.Name);
        Assert.Equal(new ThemeSeeds("#be185d", "#be185d", 2, 0.625), t.Custom.Seeds);
    }

    [Theory]
    [InlineData(99, 0.6, 5, 0.625)]    // tint kẹp về 5; 0.6 / 0.125 = 4.8 → 5 bước
    [InlineData(-3, 9, 0, 1.25)]       // kẹp cả hai đầu
    [InlineData(2.5, 0.0625, 3, 0.125)] // nửa → làm tròn lên như Math.round của JS
    public void Numbers_are_clamped_and_rounded(double tint, double radius, int expectedTint, double expectedRadius)
    {
        using var doc = JsonDocument.Parse($$"""{ "primary": "#000000", "surface": "#ffffff", "tint": {{tint.ToString(System.Globalization.CultureInfo.InvariantCulture)}}, "radius": {{radius.ToString(System.Globalization.CultureInfo.InvariantCulture)}} }""");
        var s = PreferenceRules.ParseSeeds(doc.RootElement);
        Assert.Equal((expectedTint, expectedRadius), (s!.Tint, s.Radius));
    }

    [Theory]
    [InlineData("""{ "primary": "red;}", "surface": "#ffffff", "tint": 1, "radius": 0.5 }""")]  // không nhận CSS / chữ tự do
    [InlineData("""{ "primary": "#fff", "surface": "#ffffff", "tint": 1, "radius": 0.5 }""")]   // phải #rrggbb
    [InlineData("""{ "primary": "#ffffff", "surface": "#ffffff", "tint": "2", "radius": 0.5 }""")] // số dạng chuỗi
    [InlineData("""{ "primary": "#ffffff", "surface": "#ffffff", "radius": 0.5 }""")]           // thiếu tint
    public void Bad_seeds_are_rejected(string seeds)
    {
        using var doc = JsonDocument.Parse(seeds);
        Assert.Null(PreferenceRules.ParseSeeds(doc.RootElement));
    }

    [Theory]
    [InlineData("""{ "mode": "night", "palette": "rose" }""", "theme.mode")]
    [InlineData("""{ "mode": "dark", "palette": "neon" }""", "theme.palette")]
    [InlineData("""{ "mode": "dark", "palette": "custom" }""", "theme.custom")]
    [InlineData("""{ "mode": "dark", "palette": "rose", "custom": { "seeds": { "primary": "url(x)" } } }""", "theme.custom")]
    [InlineData("""[1, 2]""", "theme")]
    public void Invalid_theme_reports_field(string json, string field)
    {
        Assert.Null(Norm(json, out var e));
        Assert.Contains(field, e.Keys);
    }

    [Fact]
    public void Null_theme_means_clear_without_error()
    {
        Assert.Null(PreferenceRules.NormalizeTheme(null, out var e1));
        Assert.Empty(e1);
        Assert.Null(Norm("null", out var e2));
        Assert.Empty(e2);
    }

    [Fact]
    public void Name_is_cleaned_and_capped()
    {
        Assert.Equal("Tự chỉnh", PreferenceRules.CleanName(" \n\t "));
        Assert.Equal(60, PreferenceRules.CleanName(new string('a', 100)).Length);
    }

    [Fact]
    public void Body_over_4kb_is_too_large()
    {
        Assert.False(PreferenceRules.TooLarge(new string('a', 4096)));
        Assert.True(PreferenceRules.TooLarge(new string('a', 10 * 1024)));
        Assert.True(PreferenceRules.TooLarge(new string('ơ', 2100))); // đếm byte UTF-8, không đếm ký tự
    }

    [Fact]
    public void Normalized_theme_round_trips_through_storage_json()
    {
        var t = Norm($$"""{ "mode": "light", "palette": "ocean", "custom": { "name": "A", "seeds": {{Seeds}} } }""", out _)!;
        var json = JsonSerializer.Serialize(t, PreferenceRules.Json);
        Assert.Contains("\"primary\":\"#be185d\"", json);
        using var doc = JsonDocument.Parse(json);
        Assert.Equal(t, PreferenceRules.NormalizeTheme(doc.RootElement.Clone(), out _));
    }

    // ---- Display (TEST-332) ----

    private static DisplayPreference? Disp(string json, out Dictionary<string, string> errors)
    {
        using var doc = JsonDocument.Parse(json);
        return PreferenceRules.NormalizeDisplay(doc.RootElement.Clone(), out errors);
    }

    [Theory]
    [InlineData("top-left")]
    [InlineData("top-center")]
    [InlineData("top-right")]
    [InlineData("bottom-left")]
    [InlineData("bottom-center")]
    [InlineData("bottom-right")]
    public void Valid_toast_positions_are_accepted(string position)
    {
        var d = Disp($$"""{ "toastPosition": "{{position}}", "sheetCloseOutside": true }""", out var e);
        Assert.Empty(e);
        Assert.Equal(new DisplayPreference(position, true), d);
    }

    [Theory]
    [InlineData("""{ "toastPosition": "middle" }""", "display.toastPosition")]
    [InlineData("""{ "toastPosition": "TOP-RIGHT" }""", "display.toastPosition")]
    [InlineData("""{ "toastPosition": 3 }""", "display.toastPosition")]
    [InlineData("""{ "sheetCloseOutside": "yes" }""", "display.sheetCloseOutside")]
    [InlineData("""[1]""", "display")]
    [InlineData("\"top-right\"", "display")]
    public void Invalid_display_is_rejected_with_camel_case_key(string json, string key)
    {
        Assert.Null(Disp(json, out var e));
        Assert.True(e.ContainsKey(key), string.Join(", ", e.Keys));
    }

    [Fact]
    public void Missing_fields_use_defaults_and_unknown_keys_are_ignored()
    {
        var d = Disp("""{ "extra": { "x": 1 }, "toastPosition": null }""", out var e);
        Assert.Empty(e);
        Assert.Equal(new DisplayPreference(PreferenceRules.DefaultToastPosition, false), d);
    }

    [Fact]
    public void Null_display_means_clear_without_errors()
    {
        Assert.Null(PreferenceRules.NormalizeDisplay(null, out var e1));
        Assert.Empty(e1);
        Assert.Null(Disp("null", out var e2));
        Assert.Empty(e2);
    }

    [Fact]
    public void Normalized_display_round_trips_through_storage_json()
    {
        var d = Disp("""{ "toastPosition": "bottom-center", "sheetCloseOutside": true }""", out _)!;
        var json = JsonSerializer.Serialize(d, PreferenceRules.Json);
        Assert.Equal("""{"toastPosition":"bottom-center","sheetCloseOutside":true}""", json);
        using var doc = JsonDocument.Parse(json);
        Assert.Equal(d, PreferenceRules.NormalizeDisplay(doc.RootElement.Clone(), out _));
    }
}
