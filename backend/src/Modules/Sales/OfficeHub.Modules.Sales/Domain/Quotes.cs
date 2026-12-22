using System.Text.Json;
using System.Text.Json.Serialization;
using OfficeHub.BuildingBlocks.Auditing;

namespace OfficeHub.Modules.Sales.Domain;

[JsonConverter(typeof(JsonStringEnumConverter<QuoteStatus>))]
public enum QuoteStatus { Draft = 0, PendingApproval = 1, Ready = 2, Sent = 3, Accepted = 4, Rejected = 5, Superseded = 6, Cancelled = 7 }

public sealed class Quote
{
    public Guid Id { get; set; } = Guid.CreateVersion7();
    public long Number { get; set; }
    public int Version { get; set; } = 1;
    public Guid CustomerId { get; set; }
    public Guid? OpportunityId { get; set; }
    public Guid? BusinessLineId { get; set; }
    public required string Title { get; set; }
    public DateOnly IssuedOn { get; set; }
    public DateOnly ValidUntil { get; set; }
    public int VatRate { get; set; }
    public decimal DiscountPercent { get; set; }
    public long Subtotal { get; set; }
    public long Discount { get; set; }
    public long BeforeTax { get; set; }
    public long Vat { get; set; }
    public long Total { get; set; }
    public QuoteStatus Status { get; set; }
    public string? Terms { get; set; }
    public string? Note { get; set; }
    public Guid OwnerEmployeeId { get; set; }
    public Guid? ApprovalRequestId { get; set; }
    public Guid? ApprovalSubjectId { get; set; }
    public string? ApprovalComment { get; set; }
    public DateTimeOffset? SentAt { get; set; }
    public DateOnly? DecidedOn { get; set; }
    public string? DecisionNote { get; set; }
    public Guid? ContractId { get; set; }
    public string? Links { get; set; }
    public DateTimeOffset CreatedAt { get; set; }
    public string CreatedByName { get; set; } = "";
    public DateTimeOffset? UpdatedAt { get; set; }
    public List<QuoteLine> Lines { get; set; } = [];
}

public sealed class QuoteLine
{
    public Guid Id { get; set; } = Guid.CreateVersion7();
    public Guid QuoteId { get; set; }
    public int Order { get; set; }
    public required string Description { get; set; }
    public string? Unit { get; set; }
    public decimal Quantity { get; set; }
    public long UnitPrice { get; set; }
    public long Amount { get; set; }
    public string? Group { get; set; }
    public string? Detail { get; set; }
}

[Audited]
public sealed class SalesSettings
{
    public int Id { get; set; } = 1;
    public decimal QuoteDiscountLimitPercent { get; set; } = QuoteRules.DefaultDiscountLimit;
    public string? QuoteTemplateKey { get; set; }
    public string? QuoteTemplateName { get; set; }
    public DateTimeOffset? UpdatedAt { get; set; }
    public string? UpdatedByName { get; set; }
}

public sealed record QuoteLink(string Url, string? Title = null);

public sealed record QuoteLineInput(string Description, string? Unit, decimal Quantity, long UnitPrice, string? Group = null, string? Detail = null);

public sealed record QuoteSection<T>(string? Letter, string? Title, IReadOnlyList<T> Lines);
public sealed record QuoteTotals(long Subtotal, long Discount, long BeforeTax, long Vat, long Total);

public static class QuoteRules
{
    public const decimal DefaultDiscountLimit = 15;
    public const int MaxLines = 200;
    public const int MaxGroupLength = 200;
    public const int MaxDetailLength = 2000;
    public const int MaxLinks = 10;
    public const int MaxLinkUrlLength = 2000;
    public const int MaxLinkTitleLength = 200;

    private static readonly JsonSerializerOptions LinkJson = new(JsonSerializerDefaults.Web) { DefaultIgnoreCondition = JsonIgnoreCondition.WhenWritingNull };

    public static string Code(long number, int version) => $"BG-{number:D5}{(version > 1 ? $"-v{version}" : "")}";

    public static long LineAmount(decimal quantity, long unitPrice) => (long)Math.Round(quantity * unitPrice, MidpointRounding.AwayFromZero);

    public static QuoteTotals Totals(IEnumerable<QuoteLineInput> lines, decimal discountPercent, int vatRate, long? manualSubtotal = null)
    {
        var list = lines as IReadOnlyCollection<QuoteLineInput> ?? lines.ToList();
        var sub = list.Count == 0 ? manualSubtotal ?? 0 : list.Sum(l => LineAmount(l.Quantity, l.UnitPrice));
        var disc = (long)Math.Round(sub * discountPercent / 100m, MidpointRounding.AwayFromZero);
        var before = sub - disc;
        var vat = (long)Math.Round(before * vatRate / 100m, MidpointRounding.AwayFromZero);
        return new QuoteTotals(sub, disc, before, vat, before + vat);
    }

    public static bool NeedsApproval(decimal discountPercent, decimal limit) => discountPercent > limit;

    public static bool IsEditable(QuoteStatus s) => s == QuoteStatus.Draft;

    public static bool CanRevise(QuoteStatus s) => s is QuoteStatus.Draft or QuoteStatus.Ready or QuoteStatus.Sent or QuoteStatus.Rejected;

    public static bool CanCancel(QuoteStatus s) => s is QuoteStatus.Draft or QuoteStatus.Ready or QuoteStatus.Sent;

    public static List<(string Field, string Message)> Validate(IReadOnlyList<QuoteLineInput> lines, decimal discountPercent, int vatRate, DateOnly issuedOn,
        DateOnly validUntil, IReadOnlyList<QuoteLink>? links = null, long? manualSubtotal = null)
    {
        var e = new List<(string, string)>();
        links ??= [];
        if (lines.Count == 0 && links.Count == 0) e.Add(("lines", "Cần ít nhất một hạng mục hoặc một link tài liệu báo giá"));
        else if (lines.Count > MaxLines) e.Add(("lines", $"Tối đa {MaxLines} hạng mục"));
        if (lines.Count == 0 && links.Count > 0 && manualSubtotal is not > 0) e.Add(("subtotal", "Báo giá không có hạng mục cần nhập số tiền Cộng lớn hơn 0"));
        if (lines.Count == 0 && manualSubtotal > SalesRules.MaxAmount) e.Add(("subtotal", "Số tiền Cộng quá lớn"));
        if (links.Count > MaxLinks) e.Add(("links", $"Tối đa {MaxLinks} link"));
        if (links.Any(l => l.Url.Length > MaxLinkUrlLength || !IsHttpUrl(l.Url))) e.Add(("links", "Link phải là địa chỉ http(s) đầy đủ (≤ 2000 ký tự)"));
        if (links.Any(l => l.Title is { Length: > MaxLinkTitleLength })) e.Add(("links", $"Tên link ≤ {MaxLinkTitleLength} ký tự"));
        if (lines.Any(l => string.IsNullOrWhiteSpace(l.Description) || l.Description.Trim().Length > 500)) e.Add(("lines", "Mỗi hạng mục cần nội dung (≤ 500 ký tự)"));
        if (lines.Any(l => l.Unit is { Length: > 30 })) e.Add(("lines", "Đơn vị tính ≤ 30 ký tự"));
        if (lines.Any(l => l.Group?.Trim() is { Length: > MaxGroupLength })) e.Add(("lines", $"Tên nhóm ≤ {MaxGroupLength} ký tự"));
        if (lines.Any(l => l.Detail?.Trim() is { Length: > MaxDetailLength })) e.Add(("lines", $"Mô tả chi tiết ≤ {MaxDetailLength} ký tự"));
        if (lines.Any(l => l.Quantity <= 0 || l.Quantity > 1_000_000 || decimal.Round(l.Quantity, 2) != l.Quantity)) e.Add(("lines", "Số lượng > 0, tối đa 2 chữ số thập phân"));
        if (lines.Any(l => l.UnitPrice < 0 || l.UnitPrice > SalesRules.MaxAmount)) e.Add(("lines", "Đơn giá không hợp lệ"));
        if (discountPercent is < 0 or > 100 || decimal.Round(discountPercent, 2) != discountPercent) e.Add(("discountPercent", "Chiết khấu từ 0 đến 100 %"));
        if (!SalesRules.VatRates.Contains(vatRate)) e.Add(("vatRate", "Thuế suất VAT chỉ 0, 5, 8 hoặc 10 %"));
        if (validUntil < issuedOn) e.Add(("validUntil", "Hiệu lực đến trước ngày báo giá"));
        if (e.Count == 0)
        {
            var t = Totals(lines, discountPercent, vatRate, manualSubtotal);
            var field = lines.Count == 0 ? "subtotal" : "lines";
            if (t.Subtotal <= 0) e.Add((field, "Tổng báo giá phải lớn hơn 0"));
            else if (t.Total > SalesRules.MaxAmount) e.Add((field, "Tổng báo giá quá lớn"));
        }
        return e;
    }

    public static List<QuoteLink> CleanLinks(IEnumerable<QuoteLink?>? links) =>
        (links ?? []).Where(l => !string.IsNullOrWhiteSpace(l?.Url))
            .Select(l => new QuoteLink(l!.Url.Trim(), string.IsNullOrWhiteSpace(l.Title) ? null : l.Title.Trim())).ToList();

    public static string? SerializeLinks(IReadOnlyList<QuoteLink> links) => links.Count == 0 ? null : JsonSerializer.Serialize(links, LinkJson);

    public static List<QuoteLink> ParseLinks(string? json)
    {
        if (string.IsNullOrWhiteSpace(json)) return [];
        try { return JsonSerializer.Deserialize<List<QuoteLink>>(json, LinkJson) ?? []; }
        catch (JsonException) { return []; }
    }

    public static string LinkKind(string url)
    {
        if (!Uri.TryCreate(url, UriKind.Absolute, out var u) || !u.Host.Equals("docs.google.com", StringComparison.OrdinalIgnoreCase)) return "other";
        var path = u.AbsolutePath;
        return path.StartsWith("/document/", StringComparison.Ordinal) ? "doc"
            : path.StartsWith("/spreadsheets/", StringComparison.Ordinal) ? "sheet"
            : path.StartsWith("/presentation/", StringComparison.Ordinal) ? "slide"
            : "other";
    }

    private static bool IsHttpUrl(string s) =>
        Uri.TryCreate(s, UriKind.Absolute, out var u) && (u.Scheme == Uri.UriSchemeHttp || u.Scheme == Uri.UriSchemeHttps) && !string.IsNullOrEmpty(u.Host);

    public static string? GroupName(string? group) =>
        string.IsNullOrWhiteSpace(group) ? null : string.Join(' ', group.Split((char[]?)null, StringSplitOptions.RemoveEmptyEntries));

    public static List<T> Arrange<T>(IEnumerable<T> lines, Func<T, string?> group) =>
        lines.Select((l, i) => (l, i, k: GroupName(group(l))?.ToUpperInvariant() ?? ""))
            .GroupBy(x => x.k).OrderBy(g => g.Min(x => x.i)).SelectMany(g => g.OrderBy(x => x.i).Select(x => x.l)).ToList();

    public static List<QuoteSection<T>> Sections<T>(IEnumerable<T> lines, Func<T, string?> group)
    {
        var result = new List<QuoteSection<T>>();
        var n = 0;
        foreach (var run in Arrange(lines, group).ChunkBy(l => GroupName(group(l))?.ToUpperInvariant()))
        {
            var title = GroupName(group(run[0]));
            result.Add(new QuoteSection<T>(title is null ? null : Letter(n++), title, run));
        }
        return result;
    }

    public static string Letter(int index) => index < 26 ? ((char)('A' + index)).ToString() : Letter(index / 26 - 1) + (char)('A' + index % 26);

    private static IEnumerable<List<T>> ChunkBy<T>(this IEnumerable<T> items, Func<T, string?> key)
    {
        List<T>? cur = null;
        string? curKey = null;
        foreach (var it in items)
        {
            var k = key(it);
            if (cur is null || k != curKey) { if (cur is not null) yield return cur; cur = []; curKey = k; }
            cur.Add(it);
        }
        if (cur is not null) yield return cur;
    }

    public static string Qty(decimal q) => q.ToString("#,##0.##", System.Globalization.CultureInfo.GetCultureInfo("vi-VN"));
    public static string Money(long v) => v.ToString("#,##0", System.Globalization.CultureInfo.GetCultureInfo("vi-VN"));
}
