namespace OfficeHub.Modules.Sales.Domain;

public sealed record MergeCounts(int Contacts, int Activities, int Touches, int Opportunities, int Quotes, int Contracts)
{
    public string Describe() =>
        $"{Contacts} liên hệ, {Activities} chăm sóc, {Touches} lượt đến, {Opportunities} cơ hội, {Quotes} báo giá, {Contracts} hợp đồng";
}

public static class CustomerMergeRules
{
    public static string? Check(Customer source, Customer target)
    {
        if (source.Id == target.Id) return "Không gộp khách vào chính nó";
        if (source.MergedIntoId is not null) return $"Khách {SalesRules.CustomerCode(source.Number)} đã được gộp trước đó";
        if (target.MergedIntoId is not null) return $"Khách {SalesRules.CustomerCode(target.Number)} đã được gộp vào khách khác — chọn khách giữ lại khác";
        return null;
    }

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

    public static string? FirstAttribution(Customer source, DateTimeOffset sourceFirst, Customer target, DateTimeOffset targetFirst) =>
        target.Attribution is null || (source.Attribution is not null && sourceFirst < targetFirst) ? source.Attribution ?? target.Attribution : target.Attribution;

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
