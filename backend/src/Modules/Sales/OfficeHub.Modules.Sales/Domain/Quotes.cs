using System.Text.Json;
using System.Text.Json.Serialization;
using OfficeHub.BuildingBlocks.Auditing;

namespace OfficeHub.Modules.Sales.Domain;

/// <summary>
/// Nháp → (giảm giá vượt ngưỡng: Chờ duyệt → ) Sẵn sàng → Đã gửi khách → Khách đồng ý / Khách từ chối. Tạo phiên bản mới → bản cũ "Đã thay".
/// Huỷ khi chưa có kết quả. Xem <see cref="QuoteRules"/>.
/// </summary>
[JsonConverter(typeof(JsonStringEnumConverter<QuoteStatus>))]
public enum QuoteStatus { Draft = 0, PendingApproval = 1, Ready = 2, Sent = 3, Accepted = 4, Rejected = 5, Superseded = 6, Cancelled = 7 }

/// <summary>Báo giá cho khách: hạng mục (số lượng × đơn giá) hoặc — khi soạn ở Google Docs / Sheets — chỉ link + số tiền Cộng nhập tay; chiết khấu %, VAT. Mã BG-00001 (+ "-v2"… theo phiên bản). Tiền VND số nguyên.</summary>
public sealed class Quote
{
    public Guid Id { get; set; } = Guid.CreateVersion7();
    /// <summary>Số báo giá — các phiên bản dùng chung số.</summary>
    public long Number { get; set; }
    public int Version { get; set; } = 1;
    public Guid CustomerId { get; set; }
    public Guid? OpportunityId { get; set; }
    public Guid? BusinessLineId { get; set; }
    public required string Title { get; set; }
    public DateOnly IssuedOn { get; set; }
    public DateOnly ValidUntil { get; set; }
    public int VatRate { get; set; }
    /// <summary>0–100, 2 chữ số thập phân.</summary>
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
    /// <summary>
    /// Mã vòng duyệt (SubjectId gửi sang Approval) — mới cho MỖI lần gửi duyệt, vì Approval chỉ cho một đơn / (loại, SubjectId):
    /// bị từ chối → sửa → gửi lại phải là đơn mới.
    /// </summary>
    public Guid? ApprovalSubjectId { get; set; }
    /// <summary>Người duyệt từ chối chiết khấu (báo giá về Nháp).</summary>
    public string? ApprovalComment { get; set; }
    public DateTimeOffset? SentAt { get; set; }
    public DateOnly? DecidedOn { get; set; }
    public string? DecisionNote { get; set; }
    /// <summary>Hợp đồng bán lập từ báo giá này.</summary>
    public Guid? ContractId { get; set; }
    /// <summary>Link tài liệu báo giá (Google Docs / Sheets…) — JSON mảng <see cref="QuoteLink"/> (cột jsonb, TEST-331); null = không có.</summary>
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
    /// <summary>Nhóm hạng mục (vd "PHÂN TÍCH &amp; THIẾT KẾ") — các dòng cùng nhóm luôn liền nhau (<see cref="QuoteRules.Arrange{T}"/>), xuất Excel thành mục A, B, C….</summary>
    public string? Group { get; set; }
    /// <summary>Mô tả chi tiết hạng mục.</summary>
    public string? Detail { get; set; }
}

/// <summary>Cấu hình Kinh doanh (một dòng Id = 1): ngưỡng chiết khấu cần duyệt (Quản trị tài chính đặt), mẫu Word báo giá (S3).</summary>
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

/// <summary>Link tài liệu báo giá: <c>Url</c> http(s) đầy đủ, <c>Title</c> tuỳ chọn.</summary>
public sealed record QuoteLink(string Url, string? Title = null);

public sealed record QuoteLineInput(string Description, string? Unit, decimal Quantity, long UnitPrice, string? Group = null, string? Detail = null);

/// <summary>Một mục của bảng báo giá: <c>Letter</c> / <c>Title</c> null = các dòng không nhóm.</summary>
public sealed record QuoteSection<T>(string? Letter, string? Title, IReadOnlyList<T> Lines);
public sealed record QuoteTotals(long Subtotal, long Discount, long BeforeTax, long Vat, long Total);

/// <summary>Báo giá — hàm thuần (test: tests/OfficeHub.Modules.Sales.Tests).</summary>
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

    /// <summary>Cộng = tổng thành tiền các dòng; báo giá không có hạng mục (soạn ở link) → <paramref name="manualSubtotal"/>.</summary>
    public static QuoteTotals Totals(IEnumerable<QuoteLineInput> lines, decimal discountPercent, int vatRate, long? manualSubtotal = null)
    {
        var list = lines as IReadOnlyCollection<QuoteLineInput> ?? lines.ToList();
        var sub = list.Count == 0 ? manualSubtotal ?? 0 : list.Sum(l => LineAmount(l.Quantity, l.UnitPrice));
        var disc = (long)Math.Round(sub * discountPercent / 100m, MidpointRounding.AwayFromZero);
        var before = sub - disc;
        var vat = (long)Math.Round(before * vatRate / 100m, MidpointRounding.AwayFromZero);
        return new QuoteTotals(sub, disc, before, vat, before + vat);
    }

    /// <summary>Chiết khấu VƯỢT ngưỡng (không bằng) → cần người có quyền Duyệt chi duyệt.</summary>
    public static bool NeedsApproval(decimal discountPercent, decimal limit) => discountPercent > limit;

    public static bool IsEditable(QuoteStatus s) => s == QuoteStatus.Draft;

    /// <summary>Tạo phiên bản mới từ: Sẵn sàng / Đã gửi / Khách từ chối / Nháp (không khi đang chờ duyệt — huỷ đơn duyệt trước).</summary>
    public static bool CanRevise(QuoteStatus s) => s is QuoteStatus.Draft or QuoteStatus.Ready or QuoteStatus.Sent or QuoteStatus.Rejected;

    public static bool CanCancel(QuoteStatus s) => s is QuoteStatus.Draft or QuoteStatus.Ready or QuoteStatus.Sent;

    /// <summary>
    /// Hạng mục 0–<see cref="MaxLines"/>; không có hạng mục thì phải có ≥ 1 link (<paramref name="links"/> đã <see cref="CleanLinks"/>) và
    /// <paramref name="manualSubtotal"/> (Cộng) &gt; 0 — có hạng mục thì bỏ qua <paramref name="manualSubtotal"/>.
    /// </summary>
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

    /// <summary>Chuẩn hoá link nhập: bỏ khoảng trắng đầu / cuối, bỏ dòng không có địa chỉ, tên rỗng → null.</summary>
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

    /// <summary>Loại link để FE hiện icon: <c>doc</c> (Google Docs), <c>sheet</c> (Google Sheets), <c>slide</c> (Google Slides), còn lại <c>other</c>.</summary>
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

    /// <summary>Tên nhóm đã chuẩn hoá: bỏ khoảng trắng thừa, rỗng → null.</summary>
    public static string? GroupName(string? group) =>
        string.IsNullOrWhiteSpace(group) ? null : string.Join(' ', group.Split((char[]?)null, StringSplitOptions.RemoveEmptyEntries));

    /// <summary>
    /// Xếp dòng để các dòng cùng nhóm liền nhau: nhóm theo thứ tự xuất hiện đầu tiên (so tên không phân biệt hoa thường), trong nhóm giữ thứ tự nhập;
    /// các dòng không nhóm gom thành một khối ở vị trí dòng không nhóm đầu tiên.
    /// </summary>
    public static List<T> Arrange<T>(IEnumerable<T> lines, Func<T, string?> group) =>
        lines.Select((l, i) => (l, i, k: GroupName(group(l))?.ToUpperInvariant() ?? ""))
            .GroupBy(x => x.k).OrderBy(g => g.Min(x => x.i)).SelectMany(g => g.OrderBy(x => x.i).Select(x => x.l)).ToList();

    /// <summary>Chia dòng (đã <see cref="Arrange{T}"/>) thành mục liền nhau; mục có tên đánh chữ A, B, …, Z, AA….</summary>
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

    /// <summary>Số lượng hiển thị kiểu VN: 1.234,5 (bỏ số 0 thừa).</summary>
    public static string Qty(decimal q) => q.ToString("#,##0.##", System.Globalization.CultureInfo.GetCultureInfo("vi-VN"));
    public static string Money(long v) => v.ToString("#,##0", System.Globalization.CultureInfo.GetCultureInfo("vi-VN"));
}
