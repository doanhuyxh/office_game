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

public sealed record ThemeSeeds(string Primary, string Surface, int Tint, double Radius);

public sealed record ThemeCustom(string Name, ThemeSeeds Seeds);

public sealed record ThemePreference(string Mode, string Palette, ThemeCustom? Custom);

public sealed record DisplayPreference(string ToastPosition, bool SheetCloseOutside);

public static partial class PreferenceRules
{
    public const int MaxBytes = 4 * 1024;
    public const int NameMax = 60, TintMax = 5;
    public const double RadiusMax = 1.25, RadiusStep = 0.125;
    public const string CustomPalette = "custom";
    public static readonly string[] Modes = ["light", "dark", "system"];
    public static readonly string[] Palettes = ["default", "ocean", "teal", "forest", "sunset", "rose", "violet", "amethyst", "graphite"];

    public static readonly string[] ToastPositions = ["top-left", "top-center", "top-right", "bottom-left", "bottom-center", "bottom-right"];
    public const string DefaultToastPosition = "top-right";

    public static readonly JsonSerializerOptions Json = JsonSerializerOptions.Web;

    [GeneratedRegex("^#[0-9a-fA-F]{6}$")]
    private static partial Regex HexRe();

    [GeneratedRegex(@"\p{Cc}")]
    private static partial Regex ControlRe();

    public static ThemePreference? NormalizeTheme(JsonElement? theme, out Dictionary<string, string> errors)
    {
        errors = [];
        if (theme is not { } t || t.ValueKind is JsonValueKind.Null or JsonValueKind.Undefined) return null;
        if (t.ValueKind != JsonValueKind.Object) { errors["theme"] = "Dữ liệu giao diện không hợp lệ"; return null; }

        var mode = Str(t, "mode");
        if (mode is null || !Modes.Contains(mode)) errors["theme.mode"] = "Chế độ phải là light / dark / system";
        var palette = Str(t, "palette");
        if (palette is null || (palette != CustomPalette && !Palettes.Contains(palette))) errors["theme.palette"] = "Bảng màu không có trong danh sách";

        ThemeCustom? custom = null;
        if (t.TryGetProperty("custom", out var c) && c.ValueKind != JsonValueKind.Null)
        {
            var seeds = c.ValueKind == JsonValueKind.Object && c.TryGetProperty("seeds", out var s) ? ParseSeeds(s) : null;
            if (seeds is null) errors["theme.custom"] = "Màu tự chỉnh thiếu hoặc sai giá trị (màu dạng #rrggbb, mức ám / bo góc là số)";
            else custom = new ThemeCustom(CleanName(Str(c, "name")), seeds);
        }
        if (palette == CustomPalette && custom is null && !errors.ContainsKey("theme.custom"))
            errors["theme.custom"] = "Chọn bảng màu tự chỉnh thì phải gửi kèm màu tự chỉnh";

        return errors.Count == 0 ? new ThemePreference(mode!, palette!, custom) : null;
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
        return new ThemeSeeds(
            primary.ToLowerInvariant(),
            surface.ToLowerInvariant(),
            (int)Math.Round(Math.Clamp(tint, 0, TintMax), MidpointRounding.AwayFromZero),
            Math.Round(Math.Clamp(radius, 0, RadiusMax) / RadiusStep, MidpointRounding.AwayFromZero) * RadiusStep);
    }

    public static string CleanName(string? name)
    {
        var n = ControlRe().Replace(name ?? "", "").Trim();
        if (n.Length > NameMax) n = n[..NameMax];
        return n.Length == 0 ? "Tự chỉnh" : n;
    }

    public static bool TooLarge(string rawJson) => Encoding.UTF8.GetByteCount(rawJson) > MaxBytes;

    private static string? Str(JsonElement o, string name) =>
        o.TryGetProperty(name, out var v) && v.ValueKind == JsonValueKind.String ? v.GetString() : null;

    private static double? Num(JsonElement o, string name) =>
        o.TryGetProperty(name, out var v) && v.ValueKind == JsonValueKind.Number && v.TryGetDouble(out var d) && double.IsFinite(d) ? d : null;
}
