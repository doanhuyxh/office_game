using System.Text;
using System.Text.Json;
using System.Text.RegularExpressions;

namespace OfficeHub.Modules.Identity.Domain;

/// <summary>Tuỳ chọn hiển thị theo tài khoản (TEST-317) — một dòng / người dùng. Chỉ lưu JSON đã chuẩn hoá, không bao giờ CSS thô.</summary>
public sealed class UserPreference
{
    public Guid UserId { get; set; }
    /// <summary>JSON <see cref="ThemePreference"/> đã chuẩn hoá bởi <see cref="PreferenceRules.NormalizeTheme"/>; null = chưa lưu.</summary>
    public string? Theme { get; set; }
    /// <summary>JSON <see cref="DisplayPreference"/> đã chuẩn hoá bởi <see cref="PreferenceRules.NormalizeDisplay"/> (TEST-332); null = chưa lưu.</summary>
    public string? Display { get; set; }
    public DateTimeOffset UpdatedAt { get; set; }
}

/// <summary>Màu gốc của bảng màu tự chỉnh — khớp <c>PaletteSeeds</c> ở FE.</summary>
public sealed record ThemeSeeds(string Primary, string Surface, int Tint, double Radius);

public sealed record ThemeCustom(string Name, ThemeSeeds Seeds);

/// <param name="Mode">light / dark / system.</param>
/// <param name="Palette">Id bảng màu có sẵn hoặc <c>custom</c>.</param>
/// <param name="Custom">Màu tự chỉnh gần nhất (giữ cả khi đang chọn bảng có sẵn).</param>
public sealed record ThemePreference(string Mode, string Palette, ThemeCustom? Custom);

/// <summary>Tuỳ chọn hiển thị khác (TEST-332).</summary>
/// <param name="ToastPosition">Vị trí thông báo (toast) — một trong <see cref="PreferenceRules.ToastPositions"/>.</param>
/// <param name="SheetCloseOutside">Đóng bảng bên khi nhấn ra ngoài.</param>
public sealed record DisplayPreference(string ToastPosition, bool SheetCloseOutside);

/// <summary>
/// Kiểm &amp; chuẩn hoá theme gửi lên — y như FE <c>parseSeeds</c> / <c>parseThemeFile</c> (<c>frontend/src/utils/theme-palette.ts</c>):
/// hex <c>#rrggbb</c> (chữ thường), số kẹp vào khoảng + làm tròn theo bước, tên ≤ 60 ký tự bỏ ký tự điều khiển, khoá lạ bỏ qua.
/// Hàm thuần — test ở tests/OfficeHub.Modules.Identity.Tests.
/// </summary>
public static partial class PreferenceRules
{
    /// <summary>Thân request tối đa (byte UTF-8).</summary>
    public const int MaxBytes = 4 * 1024;
    public const int NameMax = 60, TintMax = 5;
    public const double RadiusMax = 1.25, RadiusStep = 0.125;
    public const string CustomPalette = "custom";
    public static readonly string[] Modes = ["light", "dark", "system"];
    /// <summary>Phải khớp <c>PALETTE_PRESETS</c> ở FE (thêm bảng màu → sửa cả hai).</summary>
    public static readonly string[] Palettes = ["default", "ocean", "teal", "forest", "sunset", "rose", "violet", "graphite"];

    /// <summary>Vị trí toast — khớp <c>TOAST_POSITIONS</c> ở FE (<c>frontend/src/utils/toast-preference.ts</c>).</summary>
    public static readonly string[] ToastPositions = ["top-left", "top-center", "top-right", "bottom-left", "bottom-center", "bottom-right"];
    public const string DefaultToastPosition = "top-right";

    public static readonly JsonSerializerOptions Json = JsonSerializerOptions.Web;

    [GeneratedRegex("^#[0-9a-fA-F]{6}$")]
    private static partial Regex HexRe();

    [GeneratedRegex(@"\p{Cc}")]
    private static partial Regex ControlRe();

    /// <summary>
    /// <paramref name="theme"/> là giá trị trường <c>theme</c> của body. <c>null</c> / JSON null → trả <c>null</c> không lỗi (xoá tuỳ chọn).
    /// Sai → <c>null</c> + <paramref name="errors"/> (key camelCase, tiếng Việt).
    /// </summary>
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

    /// <summary>
    /// <paramref name="display"/> là giá trị trường <c>display</c> của body. <c>null</c> / JSON null → <c>null</c> không lỗi (xoá phần này).
    /// Thiếu <c>toastPosition</c> → mặc định <c>top-right</c>; thiếu <c>sheetCloseOutside</c> → <c>false</c>; khoá lạ bỏ qua.
    /// Sai kiểu / giá trị → <c>null</c> + <paramref name="errors"/>.
    /// </summary>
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

    /// <summary>Như FE <c>parseSeeds</c>: hex sai / thiếu số → null; số kẹp vào khoảng, làm tròn (nửa → lên, như <c>Math.round</c> của JS).</summary>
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

    /// <summary>Bỏ ký tự điều khiển, cắt khoảng trắng, ≤ 60 ký tự; trống → "Tự chỉnh".</summary>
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
