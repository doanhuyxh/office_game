using System.Text.RegularExpressions;
using OfficeHub.BuildingBlocks.Text;

namespace OfficeHub.Modules.Organization.Domain;

public sealed record SensitiveChange(
    DateOnly? DateOfBirth = null, bool ClearDateOfBirth = false,
    string? IdNumber = null, DateOnly? IdIssuedOn = null, string? IdIssuedPlace = null,
    string? BankName = null, string? BankAccount = null, string? BankAccountHolder = null)
{
    public bool IsEmpty => DateOfBirth is null && !ClearDateOfBirth && IdNumber is null && IdIssuedOn is null && IdIssuedPlace is null
                           && BankName is null && BankAccount is null && BankAccountHolder is null;
}

public static partial class PersonalProfile
{
    public const int AddressMax = 300;
    public const int NameMax = 200;
    public const int RelationMax = 50;
    public const int AvatarMaxBytes = 2 * 1024 * 1024;
    public static readonly Dictionary<string, string> AvatarTypes = new(StringComparer.OrdinalIgnoreCase)
    {
        ["image/jpeg"] = "jpg", ["image/png"] = "png", ["image/webp"] = "webp",
    };

    [GeneratedRegex(@"^[0-9]{12}$")] private static partial Regex IdRx();
    [GeneratedRegex(@"^[0-9]{6,20}$")] private static partial Regex BankAccountRx();

    public static string Digits(string s) => new(s.Where(char.IsDigit).ToArray());

    public const string PhoneInvalid = "Số điện thoại không hợp lệ (ghi kèm mã quốc gia nếu là số nước ngoài, vd +65…)";

    public static bool ValidPhone(string? s) => PhoneFormat.Normalize(s).Valid;

    public static string? NormalizePhone(string? s) => PhoneFormat.Normalize(s).E164;
    public static bool ValidIdNumber(string? s) => string.IsNullOrEmpty(s) || IdRx().IsMatch(Digits(s));
    public static bool ValidBankAccount(string? s) => string.IsNullOrEmpty(s) || BankAccountRx().IsMatch(Digits(s));

    public static string Mask(string? s) => string.IsNullOrEmpty(s) ? "" : s.Length <= 4 ? new string('•', s.Length) : new string('•', s.Length - 4) + s[^4..];

    public static IEnumerable<(string Field, string Error)> Validate(SensitiveChange c, DateOnly today)
    {
        if (c.IsEmpty) yield return ("", "Chưa có thay đổi nào");
        if (c.DateOfBirth is { } dob && (dob > today.AddYears(-15) || dob < today.AddYears(-80)))
            yield return ("dateOfBirth", "Ngày sinh không hợp lệ (từ 15 đến 80 tuổi)");
        if (!ValidIdNumber(c.IdNumber)) yield return ("idNumber", "Số CCCD gồm 12 chữ số");
        if (c.IdIssuedOn is { } iss && (iss > today || iss < today.AddYears(-30))) yield return ("idIssuedOn", "Ngày cấp CCCD không hợp lệ");
        if (c.IdIssuedPlace is { Length: > NameMax }) yield return ("idIssuedPlace", $"Nơi cấp tối đa {NameMax} ký tự");
        if (c.BankName is { Length: > 100 }) yield return ("bankName", "Tên ngân hàng tối đa 100 ký tự");
        if (!ValidBankAccount(c.BankAccount)) yield return ("bankAccount", "Số tài khoản gồm 6–20 chữ số");
        if (c.BankAccountHolder is { Length: > NameMax }) yield return ("bankAccountHolder", $"Chủ tài khoản tối đa {NameMax} ký tự");
    }

    public static SensitiveChange Normalize(SensitiveChange c) => c with
    {
        IdNumber = c.IdNumber is null ? null : Digits(c.IdNumber),
        IdIssuedPlace = c.IdIssuedPlace?.Trim(),
        BankName = c.BankName?.Trim(),
        BankAccount = c.BankAccount is null ? null : Digits(c.BankAccount),
        BankAccountHolder = c.BankAccountHolder?.Trim().ToUpperInvariant(),
    };
}
