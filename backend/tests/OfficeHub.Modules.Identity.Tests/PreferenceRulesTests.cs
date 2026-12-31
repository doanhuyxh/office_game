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

    [Theory]
    [InlineData("rose")]
    [InlineData("amethyst")]
    public void Preset_palette_without_custom_is_accepted(string palette)
    {
        var t = Norm($$"""{ "mode": "dark", "palette": "{{palette}}", "custom": null }""", out var e);
        Assert.Empty(e);
        Assert.Equal(("dark", palette), (t!.Mode, t.Palette));
        Assert.Empty(t.Customs);
    }

    [Fact]
    public void Custom_seeds_are_normalized_like_the_frontend()
    {
        var t = Norm($$"""{ "mode": "system", "palette": "custom", "custom": { "name": "  Của tôi\u0007 ", "seeds": {{Seeds}} }, "extra": 1 }""", out var e);
        Assert.Empty(e);
        Assert.Equal("custom:legacy", t!.Palette);
        Assert.Equal(new ThemeCustom("legacy", "Của tôi", new ThemeSeeds("#be185d", "#be185d", 2, 0.625)), Assert.Single(t.Customs));
    }

    [Theory]
    [InlineData(99, 0.6, 5, 0.625)]
    [InlineData(-3, 9, 0, 1.25)]
    [InlineData(2.5, 0.0625, 3, 0.125)]
    public void Numbers_are_clamped_and_rounded(double tint, double radius, int expectedTint, double expectedRadius)
    {
        using var doc = JsonDocument.Parse($$"""{ "primary": "#000000", "surface": "#ffffff", "tint": {{tint.ToString(System.Globalization.CultureInfo.InvariantCulture)}}, "radius": {{radius.ToString(System.Globalization.CultureInfo.InvariantCulture)}} }""");
        var s = PreferenceRules.ParseSeeds(doc.RootElement);
        Assert.Equal((expectedTint, expectedRadius), (s!.Tint, s.Radius));
    }

    [Theory]
    [InlineData("""{ "primary": "red;}", "surface": "#ffffff", "tint": 1, "radius": 0.5 }""")]
    [InlineData("""{ "primary": "#fff", "surface": "#ffffff", "tint": 1, "radius": 0.5 }""")]
    [InlineData("""{ "primary": "#ffffff", "surface": "#ffffff", "tint": "2", "radius": 0.5 }""")]
    [InlineData("""{ "primary": "#ffffff", "surface": "#ffffff", "radius": 0.5 }""")]
    public void Bad_seeds_are_rejected(string seeds)
    {
        using var doc = JsonDocument.Parse(seeds);
        Assert.Null(PreferenceRules.ParseSeeds(doc.RootElement));
    }

    [Theory]
    [InlineData("", 0, "auto")]
    [InlineData(", \"darkDepth\": null, \"darkButton\": null", 0, "auto")]
    [InlineData(", \"darkDepth\": 3, \"darkButton\": \"solid\"", 3, "solid")]
    [InlineData(", \"darkDepth\": 9, \"darkButton\": \"auto\"", 3, "auto")]
    [InlineData(", \"darkDepth\": -2", 0, "auto")]
    [InlineData(", \"darkDepth\": 1.5", 2, "auto")]
    public void Dark_options_are_defaulted_and_clamped(string extra, int depth, string button)
    {
        using var doc = JsonDocument.Parse($$"""{ "primary": "#000000", "surface": "#ffffff", "tint": 1, "radius": 0.5{{extra}} }""");
        var s = PreferenceRules.ParseSeeds(doc.RootElement)!;
        Assert.Equal((depth, button), (s.DarkDepth, s.DarkButton));
    }

    [Theory]
    [InlineData("\"darkDepth\": \"3\"")]
    [InlineData("\"darkButton\": \"Solid\"")]
    [InlineData("\"darkButton\": \"url(x)\"")]
    [InlineData("\"darkButton\": 1")]
    public void Dark_options_outside_the_list_are_rejected(string extra)
    {
        using var doc = JsonDocument.Parse($$"""{ "primary": "#000000", "surface": "#ffffff", "tint": 1, "radius": 0.5, {{extra}} }""");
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
    public void Body_over_8kb_is_too_large()
    {
        Assert.False(PreferenceRules.TooLarge(new string('a', 8 * 1024)));
        Assert.True(PreferenceRules.TooLarge(new string('a', 10 * 1024)));
        Assert.True(PreferenceRules.TooLarge(new string('ơ', 4200)));
    }

    [Fact]
    public void Normalized_theme_round_trips_through_storage_json()
    {
        var t = Norm($$"""{ "mode": "light", "palette": "ocean", "custom": { "name": "A", "seeds": {{Seeds}} } }""", out _)!;
        var json = JsonSerializer.Serialize(t, PreferenceRules.Json);
        Assert.Contains("\"primary\":\"#be185d\"", json);
        using var doc = JsonDocument.Parse(json);
        var back = PreferenceRules.NormalizeTheme(doc.RootElement.Clone(), out var errors)!;
        Assert.Empty(errors);
        Assert.Equal((t.Mode, t.Palette), (back.Mode, back.Palette));
        Assert.Equal(t.Customs, back.Customs);
        Assert.DoesNotContain("\"custom\":", json);
        Assert.Contains("\"darkDepth\":0,\"darkButton\":\"auto\"", json);
    }

    private static string Item(string id) => $$"""{ "id": "{{id}}", "name": "Bộ {{id}}", "seeds": {{Seeds}} }""";

    private static string Theme(string palette, params string[] ids) =>
        $$"""{ "mode": "dark", "palette": "{{palette}}", "customs": [{{string.Join(",", ids.Select(Item))}}] }""";

    private static string[] Ids(int count) => Enumerable.Range(0, count).Select(i => $"bomau{i:00}").ToArray();

    private static IReadOnlyList<ThemeCustom> Stored(params string[] ids) => Norm(Theme("default", ids), out _)!.Customs;

    [Fact]
    public void Ten_customs_are_accepted_and_one_can_be_selected()
    {
        var t = Norm(Theme("custom:bomau09", Ids(10)), out var e);
        Assert.Empty(e);
        Assert.Equal(Ids(10), t!.Customs.Select(x => x.Id));
        Assert.Equal("custom:bomau09", t.Palette);
    }

    [Theory]
    [InlineData("ab12c")]
    [InlineData("abcdefgh123456789")]
    [InlineData("ABCDEF")]
    [InlineData("abc-def")]
    [InlineData("abcdef\\n")]
    public void Bad_custom_id_is_rejected(string id)
    {
        Assert.Null(Norm(Theme("default", id), out var e));
        Assert.Contains("theme.customs", e.Keys);
    }

    [Fact]
    public void Eleventh_duplicate_or_css_custom_is_rejected()
    {
        foreach (var json in new[]
        {
            Theme("default", Ids(11)),
            Theme("default", "abcdef", "abcdef"),
            Theme("default", "abcdef").Replace("#BE185D", "url(x)"),
            """{ "mode": "dark", "palette": "default", "customs": {} }""",
            """{ "mode": "dark", "palette": "default", "customs": [1] }""",
        })
        {
            Assert.Null(Norm(json, out var e));
            Assert.Equal(["theme.customs"], e.Keys);
        }
    }

    [Fact]
    public void Selecting_a_missing_custom_is_rejected()
    {
        Assert.Null(Norm(Theme("custom:khongco", "abcdef"), out var e));
        Assert.Equal(["theme.palette"], e.Keys);
    }

    [Fact]
    public void Omitted_customs_keep_the_stored_library()
    {
        using var doc = JsonDocument.Parse("""{ "mode": "light", "palette": "custom:abcdef" }""");
        var t = PreferenceRules.NormalizeTheme(doc.RootElement, Stored("abcdef", "ghijkl"), out var e);
        Assert.Empty(e);
        Assert.Equal(["abcdef", "ghijkl"], t!.Customs.Select(x => x.Id));
    }

    [Fact]
    public void Old_client_custom_is_merged_without_losing_the_library()
    {
        using var doc = JsonDocument.Parse($$"""{ "mode": "light", "palette": "custom", "custom": { "name": "Cũ", "seeds": {{Seeds}} } }""");
        var t = PreferenceRules.NormalizeTheme(doc.RootElement, Stored("abcdef"), out var e)!;
        Assert.Empty(e);
        Assert.Equal("custom:legacy", t.Palette);
        Assert.Equal(["legacy", "abcdef"], t.Customs.Select(x => x.Id));

        var again = PreferenceRules.NormalizeTheme(doc.RootElement, t.Customs, out _)!;
        Assert.Equal(t.Customs, again.Customs);

        Assert.Null(PreferenceRules.NormalizeTheme(doc.RootElement, Stored(Ids(10)), out var full));
        Assert.Contains("theme.customs", full.Keys);
    }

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
