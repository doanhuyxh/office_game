using System.Text;
using System.Text.Json;
using System.Text.RegularExpressions;

namespace OfficeHub.Modules.Identity.Domain;

public sealed class UserPreference
{
    public Guid UserId { get; set; }
    public string? Theme { get; set; }
    public string? Display { get; set; }
    public DateTimeOffset UpdatedAt { get; set; }
}

public sealed record ThemeSeeds(string Primary, string Surface, int Tint, double Radius,
    int DarkDepth = 0, string DarkButton = PreferenceRules.DefaultDarkButton);

public sealed record ThemeCustom(string Id, string Name, ThemeSeeds Seeds);

public sealed record ThemePreference(string Mode, string Palette, IReadOnlyList<ThemeCustom> Customs);

public sealed record DisplayPreference(string ToastPosition, bool SheetCloseOutside);

public static partial class PreferenceRules
{
    public const int MaxBytes = 8 * 1024;
    public const int CustomsMax = 10;
    public const string LegacyCustomId = "legacy";
    public const string CustomPrefix = "custom:";
    public const int NameMax = 60, TintMax = 5;
    public const double RadiusMax = 1.25, RadiusStep = 0.125;
    public const string CustomPalette = "custom";
    public const int DarkDepthMax = 3;
    public const string DefaultDarkButton = "auto";
    public static readonly string[] DarkButtons = [DefaultDarkButton, "solid"];
    public static readonly string[] Modes = ["light", "dark", "system"];
    public static readonly string[] Palettes = ["default", "ocean", "teal", "forest", "sunset", "rose", "violet", "amethyst", "graphite"];

    public static readonly string[] ToastPositions = ["top-left", "top-center", "top-right", "bottom-left", "bottom-center", "bottom-right"];
    public const string DefaultToastPosition = "top-right";

    public static readonly JsonSerializerOptions Json = JsonSerializerOptions.Web;

    [GeneratedRegex("^#[0-9a-fA-F]{6}$")]
    private static partial Regex HexRe();

    [GeneratedRegex(@"^[a-z0-9]{6,16}\z")]
    private static partial Regex CustomIdRe();

    [GeneratedRegex(@"\p{Cc}")]
    private static partial Regex ControlRe();

    public static ThemePreference? NormalizeTheme(JsonElement? theme, out Dictionary<string, string> errors) =>
        NormalizeTheme(theme, [], out errors);

    public static ThemePreference? NormalizeTheme(JsonElement? theme, IReadOnlyList<ThemeCustom> stored, out Dictionary<string, string> errors)
    {
        errors = [];
        if (theme is not { } t || t.ValueKind is JsonValueKind.Null or JsonValueKind.Undefined) return null;
        if (t.ValueKind != JsonValueKind.Object) { errors["theme"] = "Dữ liệu giao diện không hợp lệ"; return null; }

        var mode = Str(t, "mode");
        if (mode is null || !Modes.Contains(mode)) errors["theme.mode"] = "Chế độ phải là light / dark / system";

        List<ThemeCustom>? sent = null;
        if (t.TryGetProperty("customs", out var list) && list.ValueKind != JsonValueKind.Null)
        {
            sent = ParseCustoms(list);
            if (sent is null)
                errors["theme.customs"] = $"Danh sách bộ màu tối đa {CustomsMax} mục, mã không trùng (6–16 ký tự a-z, 0-9), màu dạng #rrggbb";
        }

        ThemeCustom? legacy = null;
        if (t.TryGetProperty("custom", out var c) && c.ValueKind != JsonValueKind.Null)
        {
            var seeds = c.ValueKind == JsonValueKind.Object && c.TryGetProperty("seeds", out var s) ? ParseSeeds(s) : null;
            if (seeds is null) errors["theme.custom"] = "Màu tự chỉnh thiếu hoặc sai giá trị (màu dạng #rrggbb, mức ám / bo góc là số)";
            else legacy = new ThemeCustom(LegacyCustomId, CleanName(Str(c, "name")), seeds);
        }

        var palette = Str(t, "palette");
        var customs = sent ?? [.. stored];
        if (legacy is not null && (sent is null || palette == CustomPalette))
        {
            var at = customs.FindIndex(x => x.Id == LegacyCustomId);
            if (at >= 0) customs[at] = legacy;
            else if (customs.Count < CustomsMax) customs.Insert(0, legacy);
            else errors["theme.customs"] = $"Đã đủ {CustomsMax} bộ màu";
        }

        if (palette == CustomPalette)
        {
            if (legacy is null) errors.TryAdd("theme.custom", "Chọn bảng màu tự chỉnh thì phải gửi kèm màu tự chỉnh");
            palette = CustomPrefix + LegacyCustomId;
        }
        else if (palette is not null && palette.StartsWith(CustomPrefix, StringComparison.Ordinal))
        {
            if (!errors.ContainsKey("theme.customs") && !customs.Any(x => CustomPrefix + x.Id == palette))
                errors["theme.palette"] = "Bộ màu đang chọn không có trong danh sách của bạn";
        }
        else if (palette is null || !Palettes.Contains(palette)) errors["theme.palette"] = "Bảng màu không có trong danh sách";

        return errors.Count == 0 ? new ThemePreference(mode!, palette!, customs) : null;
    }

    private static List<ThemeCustom>? ParseCustoms(JsonElement list)
    {
        if (list.ValueKind != JsonValueKind.Array || list.GetArrayLength() > CustomsMax) return null;
        var result = new List<ThemeCustom>();
        foreach (var item in list.EnumerateArray())
        {
            if (item.ValueKind != JsonValueKind.Object) return null;
            var id = Str(item, "id");
            if (id is null || !CustomIdRe().IsMatch(id) || result.Any(x => x.Id == id)) return null;
            if (!item.TryGetProperty("seeds", out var s) || ParseSeeds(s) is not { } seeds) return null;
            result.Add(new ThemeCustom(id, CleanName(Str(item, "name")), seeds));
        }
        return result;
    }

    public static DisplayPreference? NormalizeDisplay(JsonElement? display, out Dictionary<string, string> errors)
    {
        errors = [];
        if (display is not { } d || d.ValueKind is JsonValueKind.Null or JsonValueKind.Undefined) return null;
        if (d.ValueKind != JsonValueKind.Object) { errors["display"] = "Dữ liệu tuỳ chọn hiển thị không hợp lệ"; return null; }

        var position = DefaultToastPosition;
        if (d.TryGetProperty("toastPosition", out var p) && p.ValueKind != JsonValueKind.Null)
        {
            if (p.ValueKind == JsonValueKind.String && ToastPositions.Contains(p.GetString())) position = p.GetString()!;
            else errors["display.toastPosition"] = "Vị trí thông báo phải là trên / dưới × trái / giữa / phải (vd top-right)";
        }
        var closeOutside = false;
        if (d.TryGetProperty("sheetCloseOutside", out var c) && c.ValueKind != JsonValueKind.Null)
        {
            if (c.ValueKind is JsonValueKind.True or JsonValueKind.False) closeOutside = c.GetBoolean();
            else errors["display.sheetCloseOutside"] = "Đóng bảng bên khi nhấn ra ngoài phải là true / false";
        }
        return errors.Count == 0 ? new DisplayPreference(position, closeOutside) : null;
    }

    public static ThemeSeeds? ParseSeeds(JsonElement s)
    {
        if (s.ValueKind != JsonValueKind.Object) return null;
        var primary = Str(s, "primary");
        var surface = Str(s, "surface");
        if (primary is null || !HexRe().IsMatch(primary) || surface is null || !HexRe().IsMatch(surface)) return null;
        if (Num(s, "tint") is not { } tint || Num(s, "radius") is not { } radius) return null;
        double depth = 0;
        if (Has(s, "darkDepth"))
        {
            if (Num(s, "darkDepth") is not { } sent) return null;
            depth = sent;
        }
        var button = Has(s, "darkButton") ? Str(s, "darkButton") : DefaultDarkButton;
        if (button is null || !DarkButtons.Contains(button)) return null;
        return new ThemeSeeds(
            primary.ToLowerInvariant(),
            surface.ToLowerInvariant(),
            (int)Math.Round(Math.Clamp(tint, 0, TintMax), MidpointRounding.AwayFromZero),
            Math.Round(Math.Clamp(radius, 0, RadiusMax) / RadiusStep, MidpointRounding.AwayFromZero) * RadiusStep,
            (int)Math.Round(Math.Clamp(depth, 0, DarkDepthMax), MidpointRounding.AwayFromZero),
            button);
    }

    public static string CleanName(string? name)
    {
        var n = ControlRe().Replace(name ?? "", "").Trim();
        if (n.Length > NameMax) n = n[..NameMax];
        return n.Length == 0 ? "Tự chỉnh" : n;
    }

    public static bool TooLarge(string rawJson) => Encoding.UTF8.GetByteCount(rawJson) > MaxBytes;

    private static bool Has(JsonElement o, string name) => o.TryGetProperty(name, out var v) && v.ValueKind != JsonValueKind.Null;

    private static string? Str(JsonElement o, string name) =>
        o.TryGetProperty(name, out var v) && v.ValueKind == JsonValueKind.String ? v.GetString() : null;

    private static double? Num(JsonElement o, string name) =>
        o.TryGetProperty(name, out var v) && v.ValueKind == JsonValueKind.Number && v.TryGetDouble(out var d) && double.IsFinite(d) ? d : null;
}
