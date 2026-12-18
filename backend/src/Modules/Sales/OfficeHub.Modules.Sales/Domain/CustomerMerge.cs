namespace OfficeHub.Modules.Sales.Domain;

/// <summary>Số bản ghi đã chuyển khi gộp khách (TEST-324).</summary>
public sealed record MergeCounts(int Contacts, int Activities, int Touches, int Opportunities, int Quotes, int Contracts)
{
    public string Describe() =>
        $"{Contacts} liên hệ, {Activities} chăm sóc, {Touches} lượt đến, {Opportunities} cơ hội, {Quotes} báo giá, {Contracts} hợp đồng";
}

/// <summary>
/// Gộp khách trùng (TEST-324): khách bị gộp (<c>source</c>) chuyển mọi dữ liệu con sang khách giữ lại (<c>target</c>), rồi ngừng + trỏ
/// <see cref="Customer.MergedIntoId"/>. Không gộp ngược. Hàm thuần — endpoint chỉ điều phối.
/// </summary>
public static class CustomerMergeRules
{
    /// <summary>Lỗi chặn gộp (null = được gộp).</summary>
    public static string? Check(Customer source, Customer target)
    {
        if (source.Id == target.Id) return "Không gộp khách vào chính nó";
        if (source.MergedIntoId is not null) return $"Khách {SalesRules.CustomerCode(source.Number)} đã được gộp trước đó";
        if (target.MergedIntoId is not null) return $"Khách {SalesRules.CustomerCode(target.Number)} đã được gộp vào khách khác — chọn khách giữ lại khác";
        return null;
    }

    /// <summary>
    /// Thông tin khách giữ lại còn trống → lấy từ khách bị gộp (SĐT, email, MST, địa chỉ, nguồn chữ tự do). Trả các trường đã lấy (để ghi nhật ký).
    /// MST là unique → endpoint phải xoá MST ở khách bị gộp trước khi lưu khách giữ lại.
    /// </summary>
    public static List<string> FillBlanks(Customer source, Customer target)
    {
        var taken = new List<string>();
        if (target.Phone is null && source.Phone is not null) { target.Phone = source.Phone; taken.Add("SĐT"); }
        if (target.Email is null && source.Email is not null) { target.Email = source.Email; taken.Add("email"); }
        if (target.TaxCode is null && source.TaxCode is not null) { target.TaxCode = source.TaxCode; taken.Add("MST"); }
        if (target.Address is null && source.Address is not null) { target.Address = source.Address; taken.Add("địa chỉ"); }
        if (target.Source is null && source.Source is not null) { target.Source = source.Source; taken.Add("chi tiết nguồn"); }
        return taken;
    }

    /// <summary>
    /// Nguồn lần đầu của khách sau gộp = nguồn của khách đến <b>sớm hơn</b> (lượt đến đầu tiên, không có lượt thì ngày tạo);
    /// khách giữ lại chưa có nguồn → lấy của khách bị gộp.
    /// </summary>
    public static string? FirstAttribution(Customer source, DateTimeOffset sourceFirst, Customer target, DateTimeOffset targetFirst) =>
        target.Attribution is null || (source.Attribution is not null && sourceFirst < targetFirst) ? source.Attribution ?? target.Attribution : target.Attribution;

    /// <summary>Đi theo chuỗi gộp tới khách cuối (khách đã gộp → khách giữ lại); dừng khi vòng lặp hoặc quá 10 bước.</summary>
    public static Guid Resolve(Guid id, IReadOnlyDictionary<Guid, Guid?> mergedInto)
    {
        var seen = new HashSet<Guid>();
        while (mergedInto.TryGetValue(id, out var next) && next is { } n && seen.Add(id) && seen.Count <= 10) id = n;
        return id;
    }

    public static string NoteText(Customer source, MergeCounts n, IReadOnlyCollection<string> taken, string? reason) =>
        $"Gộp khách {SalesRules.CustomerCode(source.Number)} ({source.Name}) vào khách này: chuyển {n.Describe()}"
        + (taken.Count > 0 ? $"; lấy {string.Join(", ", taken)}" : "")
        + (string.IsNullOrWhiteSpace(reason) ? "." : $". Lý do: {reason.Trim()}");
}
