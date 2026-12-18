using PhoneNumbers;

namespace OfficeHub.BuildingBlocks.Text;

/// <summary>
/// Số điện thoại theo chuẩn quốc tế E.164 (<c>+84912345678</c>) — TEST-320. Dùng libphonenumber (Google) để kiểm hợp lệ theo từng quốc gia.
/// Nhận mọi cách viết thường gặp: <c>0912 345 678</c>, <c>(+84) 912.345.678</c>, <c>0084912345678</c>, <c>84912345678</c>; số bắt đầu bằng 0 hiểu theo
/// quốc gia mặc định (VN).
/// </summary>
public static class PhoneFormat
{
    public const string DefaultRegion = "VN";
    private static readonly PhoneNumberUtil Util = PhoneNumberUtil.GetInstance();

    /// <summary>Kết quả chuẩn hoá: <see cref="E164"/> null khi đầu vào trống; <see cref="Valid"/> false khi không phải số điện thoại hợp lệ.</summary>
    public readonly record struct Result(bool Valid, string? E164);

    /// <summary>Chuẩn hoá về E.164. Trống → (true, null). Không hợp lệ → (false, null).</summary>
    public static Result Normalize(string? raw, string defaultRegion = DefaultRegion)
    {
        if (string.IsNullOrWhiteSpace(raw)) return new(true, null);
        var s = raw.Trim();
        if (!s.All(IsPhoneChar)) return new(false, null); // libphonenumber tự bỏ chữ cái ("abc0912…") — không nhận
        if (s.StartsWith("00", StringComparison.Ordinal)) s = "+" + s[2..];
        if (TryParse(s, defaultRegion) is { } n) return new(true, n);
        // "84912345678" (thiếu dấu +): thử như số quốc tế
        var digits = new string(s.Where(char.IsDigit).ToArray());
        if (!s.Contains('+') && digits.Length >= 8 && TryParse("+" + digits, defaultRegion) is { } intl) return new(true, intl);
        return new(false, null);
    }

    private static bool IsPhoneChar(char ch) => char.IsAsciiDigit(ch) || ch is '+' or ' ' or '.' or '-' or '(' or ')';

    private static string? TryParse(string s, string region)
    {
        try
        {
            var n = Util.Parse(s, region);
            return Util.IsValidNumber(n) ? Util.Format(n, PhoneNumberFormat.E164) : null;
        }
        catch (NumberParseException) { return null; }
    }

    /// <summary>Hiển thị dạng quốc tế có khoảng trắng (<c>+84 912 345 678</c>) cho tài liệu xuất ra; không đọc được → trả nguyên văn.</summary>
    public static string Display(string? stored)
    {
        if (string.IsNullOrWhiteSpace(stored)) return "";
        try { return Util.Format(Util.Parse(stored, DefaultRegion), PhoneNumberFormat.INTERNATIONAL); }
        catch (NumberParseException) { return stored; }
    }

    /// <summary>
    /// Phần chữ số để tìm "chứa" trong cột lưu E.164 khi người dùng gõ một số (đầy đủ hoặc một đoạn): bỏ ký tự định dạng, bỏ tiền tố
    /// <c>00</c> / <c>0</c> / mã VN <c>84</c> để <c>0912…</c>, <c>+84912…</c>, <c>912…</c> đều khớp <c>+84912…</c>. Không giống số (ít hơn 4 chữ số,
    /// có chữ cái) → null.
    /// </summary>
    public static string? SearchDigits(string? term)
    {
        if (string.IsNullOrWhiteSpace(term)) return null;
        var t = term.Trim();
        if (!t.All(IsPhoneChar)) return null;
        var d = new string(t.Where(char.IsDigit).ToArray());
        if (d.StartsWith("00", StringComparison.Ordinal)) d = d[2..];
        else if (d.StartsWith('0')) d = d[1..];
        if (d.StartsWith("84", StringComparison.Ordinal) && d.Length >= 11) d = d[2..];
        return d.Length >= 4 ? d : null;
    }
}
