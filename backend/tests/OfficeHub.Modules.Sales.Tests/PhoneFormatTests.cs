using OfficeHub.BuildingBlocks.Text;

namespace OfficeHub.Modules.Sales.Tests;

/// <summary>TEST-320: SĐT khách hàng / người liên hệ lưu E.164 (libphonenumber), tìm kiếm khớp mọi cách gõ.</summary>
public class PhoneFormatTests
{
    [Theory]
    [InlineData("0912345678", "+84912345678")]           // VN di động
    [InlineData("0912 345 678", "+84912345678")]
    [InlineData("(+84) 912.345.678", "+84912345678")]
    [InlineData("+84 912-345-678", "+84912345678")]
    [InlineData("84912345678", "+84912345678")]          // thiếu dấu +
    [InlineData("0084912345678", "+84912345678")]        // tiền tố quốc tế 00
    [InlineData("+84 0912 345 678", "+84912345678")]     // thừa số 0 sau mã quốc gia
    [InlineData("0243 456 7890", "+842434567890")]       // VN cố định Hà Nội
    [InlineData("02838221234", "+842838221234")]         // VN cố định TP.HCM
    [InlineData("+65 9123 4567", "+6591234567")]         // Singapore
    [InlineData("+1 (415) 555-2671", "+14155552671")]    // Mỹ
    [InlineData("+44 20 7946 0958", "+442079460958")]    // Anh
    public void Normalizes_to_E164(string raw, string expected)
    {
        var r = PhoneFormat.Normalize(raw);
        Assert.True(r.Valid, raw);
        Assert.Equal(expected, r.E164);
    }

    [Theory]
    [InlineData(null)]
    [InlineData("")]
    [InlineData("   ")]
    public void Empty_is_valid_and_null(string? raw) => Assert.Equal(new PhoneFormat.Result(true, null), PhoneFormat.Normalize(raw));

    [Theory]
    [InlineData("12345")]
    [InlineData("091234")]          // quá ngắn
    [InlineData("09123456789012")]  // quá dài
    [InlineData("0112345678")]      // đầu số VN không tồn tại
    [InlineData("abc0912345678")]
    [InlineData("+999 123 456 789")] // mã quốc gia không tồn tại
    public void Rejects_invalid(string raw)
    {
        var r = PhoneFormat.Normalize(raw);
        Assert.False(r.Valid, raw);
        Assert.Null(r.E164);
    }

    [Fact]
    public void Already_E164_is_unchanged() => Assert.Equal("+84912345678", PhoneFormat.Normalize("+84912345678").E164);

    [Theory]
    [InlineData("0912345678", "912345678")]
    [InlineData("+84 912 345 678", "912345678")]
    [InlineData("84912345678", "912345678")]
    [InlineData("912 345", "912345")]
    [InlineData("0912", "912")]       // < 4 chữ số sau khi bỏ tiền tố → null (xem test dưới)
    [InlineData("00659123", "659123")]
    public void Search_digits_strip_prefixes(string term, string expected)
    {
        if (expected.Length < 4) Assert.Null(PhoneFormat.SearchDigits(term));
        else Assert.Equal(expected, PhoneFormat.SearchDigits(term));
    }

    [Theory]
    [InlineData("Công ty ABC")]
    [InlineData("a@b.vn")]
    [InlineData("12")]
    [InlineData(null)]
    public void Search_digits_null_for_non_phone(string? term) => Assert.Null(PhoneFormat.SearchDigits(term));

    [Theory]
    [InlineData("+84912345678", "+84 912 345 678")]
    [InlineData(null, "")]
    [InlineData("khong-phai-so", "khong-phai-so")]
    public void Display_international(string? stored, string expected) => Assert.Equal(expected, PhoneFormat.Display(stored));
}
