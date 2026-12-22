using PhoneNumbers;

namespace OfficeHub.BuildingBlocks.Text;

public static class PhoneFormat
{
    public const string DefaultRegion = "VN";
    private static readonly PhoneNumberUtil Util = PhoneNumberUtil.GetInstance();

    public readonly record struct Result(bool Valid, string? E164);

    public static Result Normalize(string? raw, string defaultRegion = DefaultRegion)
    {
        if (string.IsNullOrWhiteSpace(raw)) return new(true, null);
        var s = raw.Trim();
        if (!s.All(IsPhoneChar)) return new(false, null); // libphonenumber tự bỏ chữ cái ("abc0912…") — không nhận
        if (s.StartsWith("00", StringComparison.Ordinal)) s = "+" + s[2..];
        if (TryParse(s, defaultRegion) is { } n) return new(true, n);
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

    public static string Display(string? stored)
    {
        if (string.IsNullOrWhiteSpace(stored)) return "";
        try { return Util.Format(Util.Parse(stored, DefaultRegion), PhoneNumberFormat.INTERNATIONAL); }
        catch (NumberParseException) { return stored; }
    }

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
