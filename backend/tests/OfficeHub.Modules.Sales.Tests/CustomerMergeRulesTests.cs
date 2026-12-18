using OfficeHub.Modules.Sales.Domain;

namespace OfficeHub.Modules.Sales.Tests;

/// <summary>TEST-324: gộp khách trùng — điều kiện, lấy thông tin còn trống, nguồn lần đầu, chuỗi gộp.</summary>
public class CustomerMergeRulesTests
{
    private static readonly DateTimeOffset T0 = new(2026, 12, 1, 0, 0, 0, TimeSpan.Zero);
    private static Customer C(long n, string? phone = null, string? email = null, string? tax = null, string? attr = null) =>
        new() { Number = n, Name = $"Khách {n}", Phone = phone, Email = email, TaxCode = tax, Attribution = attr, CreatedAt = T0 };

    [Fact]
    public void Check_rejects_self_and_already_merged()
    {
        var a = C(1);
        var b = C(2);
        Assert.NotNull(CustomerMergeRules.Check(a, a));
        Assert.Null(CustomerMergeRules.Check(a, b));
        a.MergedIntoId = Guid.NewGuid();
        Assert.Contains("KH-00001", CustomerMergeRules.Check(a, b));
        a.MergedIntoId = null;
        b.MergedIntoId = Guid.NewGuid();
        Assert.Contains("khách giữ lại khác", CustomerMergeRules.Check(a, b));
    }

    [Fact]
    public void FillBlanks_takes_only_empty_fields()
    {
        var src = C(1, "+84901111111", "a@x.vn", "0101");
        src.Address = "HN";
        var dst = C(2, "+84902222222");
        var taken = CustomerMergeRules.FillBlanks(src, dst);
        Assert.Equal("+84902222222", dst.Phone); // giữ SĐT của khách giữ lại
        Assert.Equal("a@x.vn", dst.Email);
        Assert.Equal("0101", dst.TaxCode);
        Assert.Equal("HN", dst.Address);
        Assert.Equal(["email", "MST", "địa chỉ"], taken);
    }

    [Fact]
    public void FirstAttribution_keeps_earliest_source()
    {
        var src = C(1, attr: "{\"channel\":\"PaidAds\"}");
        var dst = C(2, attr: "{\"channel\":\"Other\"}");
        Assert.Equal(src.Attribution, CustomerMergeRules.FirstAttribution(src, T0, dst, T0.AddDays(1)));
        Assert.Equal(dst.Attribution, CustomerMergeRules.FirstAttribution(src, T0.AddDays(1), dst, T0));
        Assert.Equal(dst.Attribution, CustomerMergeRules.FirstAttribution(C(3), T0.AddDays(-5), dst, T0)); // khách bị gộp không có nguồn
        Assert.Equal(src.Attribution, CustomerMergeRules.FirstAttribution(src, T0.AddDays(5), C(4), T0)); // khách giữ lại chưa có nguồn
    }

    [Fact]
    public void Resolve_follows_chain_and_stops_on_cycle()
    {
        Guid a = Guid.NewGuid(), b = Guid.NewGuid(), c = Guid.NewGuid();
        Assert.Equal(c, CustomerMergeRules.Resolve(a, new Dictionary<Guid, Guid?> { [a] = b, [b] = c }));
        Assert.Equal(a, CustomerMergeRules.Resolve(a, new Dictionary<Guid, Guid?>()));
        var cycle = CustomerMergeRules.Resolve(a, new Dictionary<Guid, Guid?> { [a] = b, [b] = a }); // dữ liệu hỏng không treo
        Assert.True(cycle == a || cycle == b);
    }

    [Fact]
    public void NoteText_lists_counts_taken_and_reason()
    {
        var text = CustomerMergeRules.NoteText(C(7), new MergeCounts(1, 2, 3, 4, 5, 6), ["SĐT"], " trùng form ");
        Assert.Contains("KH-00007", text);
        Assert.Contains("1 liên hệ, 2 chăm sóc, 3 lượt đến, 4 cơ hội, 5 báo giá, 6 hợp đồng", text);
        Assert.Contains("lấy SĐT", text);
        Assert.EndsWith("Lý do: trùng form", text);
    }
}
