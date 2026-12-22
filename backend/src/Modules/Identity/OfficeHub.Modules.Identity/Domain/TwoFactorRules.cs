using System.Text;

namespace OfficeHub.Modules.Identity.Domain;

public static class TwoFactorRules
{
    public const int RecoveryCodeCount = 10;

    // Tên token trong identity.user_tokens do UserStore của Identity dùng (LoginProvider = "[AspNetUserStore]").
    public const string StoreProvider = "[AspNetUserStore]";
    public const string AuthenticatorKeyName = "AuthenticatorKey";
    public const string RecoveryCodesName = "RecoveryCodes";

    public static string FormatKey(string key)
    {
        var sb = new StringBuilder();
        for (var i = 0; i < key.Length; i += 4)
        {
            if (i > 0) sb.Append(' ');
            sb.Append(key.AsSpan(i, Math.Min(4, key.Length - i)));
        }
        return sb.ToString().ToLowerInvariant();
    }

    public static string AuthenticatorUri(string issuer, string account, string key) =>
        $"otpauth://totp/{Uri.EscapeDataString(issuer)}:{Uri.EscapeDataString(account)}" +
        $"?secret={key.Replace(" ", "").ToUpperInvariant()}&issuer={Uri.EscapeDataString(issuer)}&digits=6";

    public static string NormalizeCode(string? code) =>
        new((code ?? "").Where(c => !char.IsWhiteSpace(c) && c != '-').ToArray());

    /// <summary>
    /// Mã dự phòng do Identity sinh có dạng "XXXXX-XXXXX" (chữ HOA) và so khớp chính xác →
    /// chấp nhận người dùng gõ thường / thiếu gạch / có khoảng trắng.
    /// </summary>
    public static string NormalizeRecoveryCode(string? code)
    {
        var s = new string((code ?? "").Where(c => !char.IsWhiteSpace(c) && c != '-').ToArray()).ToUpperInvariant();
        return s.Length == 10 ? $"{s[..5]}-{s[5..]}" : s;
    }

    public static bool IsTotpFormat(string code) => code.Length == 6 && code.All(char.IsAsciiDigit);
}

public static class ReauthRules
{
    public static readonly TimeSpan RecentLoginWindow = TimeSpan.FromMinutes(10);

    public static bool IsRecentLogin(DateTimeOffset? lastLoginAt, DateTimeOffset now) =>
        lastLoginAt is { } t && t <= now && now - t <= RecentLoginWindow;
}
