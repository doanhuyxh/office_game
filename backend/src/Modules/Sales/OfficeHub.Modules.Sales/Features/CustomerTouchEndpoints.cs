using System.Security.Claims;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.AspNetCore.Routing;
using Microsoft.EntityFrameworkCore;
using OfficeHub.BuildingBlocks.Http;
using OfficeHub.Modules.Notification.Contracts;
using OfficeHub.Modules.Organization.Contracts;
using OfficeHub.Modules.Sales.Domain;
using OfficeHub.Modules.Sales.Infrastructure;

namespace OfficeHub.Modules.Sales.Features;

public sealed record CustomerTouchDto(Guid Id, DateTimeOffset At, DateTimeOffset LastAt, int Count, CustomerAttribution? Attribution, string CreatedByName, string? Note);
public sealed record CreateTouch(AttributionInput? Attribution, string? Note = null);
public sealed record TouchResult(Guid Id, bool Merged);
/// <summary>Khách trùng SĐT / email mà người tạo được xem (trả trong 409).</summary>
public sealed record DuplicateCustomerDto(Guid Id, string Code, string Name);

/// <summary>
/// Lượt khách đến + chống trùng khách theo SĐT / email (TEST-322). Một người = một khách; mỗi lần quay lại = một lượt (<see cref="CustomerTouch"/>).
/// Khách trùng do người khác phụ trách (người nhập không được xem) → chỉ báo "Đã có khách", không lộ mã / tên / người phụ trách,
/// nhưng vẫn ghi lượt vào khách đó + báo người phụ trách.
/// </summary>
internal static class CustomerTouchEndpoints
{
    public const string HiddenDuplicate = "Đã có khách trong hệ thống với SĐT / email này — liên hệ quản lý để được giao lại khách";

    public static void Map(RouteGroupBuilder g)
    {
        g.MapPost("/customers/{id:guid}/touches", CreateAsync);
    }

    internal sealed record Match(Guid Id, long Number, string Name, Guid OwnerEmployeeId);

    /// <summary>Khách có SĐT (E.164) hoặc email (chữ thường) trùng — ở chính khách hoặc người liên hệ của khách. Gồm cả khách đã ngừng; khách đã gộp → khách giữ lại.</summary>
    internal static async Task<List<Match>> FindDuplicatesAsync(SalesDbContext db, string? phone, string? email, CancellationToken ct)
    {
        if (phone is null && email is null) return [];
        var q = db.Customers.AsNoTracking().Where(c =>
            (phone != null && (c.Phone == phone || c.Contacts.Any(x => x.Phone == phone)))
            || (email != null && (c.Email == email || c.Contacts.Any(x => x.Email == email))));
        var hits = await q.OrderBy(c => c.Number).Take(20).Select(c => new { c.Id, c.MergedIntoId }).ToListAsync(ct);
        if (hits.Count == 0) return [];
        // Khách đã gộp (TEST-324) → trỏ về khách giữ lại, để khách quay lại ghi vào đúng khách đang dùng
        var ids = hits.Select(h => h.Id).ToHashSet();
        if (hits.Any(h => h.MergedIntoId is not null))
        {
            var chain = await db.Customers.AsNoTracking().Where(c => c.MergedIntoId != null).Select(c => new { c.Id, c.MergedIntoId })
                .ToDictionaryAsync(c => c.Id, c => c.MergedIntoId, ct);
            ids = [.. ids.Select(id => CustomerMergeRules.Resolve(id, chain))];
        }
        return await db.Customers.AsNoTracking().Where(c => ids.Contains(c.Id)).OrderBy(c => c.Number)
            .Select(c => new Match(c.Id, c.Number, c.Name, c.OwnerEmployeeId)).ToListAsync(ct);
    }

    /// <summary>
    /// Ghi một lượt: cùng kênh + nguồn + chiến dịch với lượt gần nhất trong 24 giờ → gộp (Count++), không báo lại. Lượt mới do người khác
    /// người phụ trách ghi → báo người phụ trách (<c>customer_returned</c>). Chưa SaveChanges.
    /// </summary>
    internal static async Task<(CustomerTouch Touch, bool Merged)> RecordAsync(SalesDbContext db, INotifier notifier, IEmployeeDirectory dir, Guid customerId,
        CustomerAttribution attribution, SalesViewer v, string? note, DateTimeOffset now, bool notify, CancellationToken ct)
    {
        var last = await db.CustomerTouches.Where(t => t.CustomerId == customerId).OrderByDescending(t => t.LastAt).FirstOrDefaultAsync(ct);
        if (last is not null && AttributionRules.SameTouch(last.LastAt, AttributionRules.Deserialize(last.Attribution), attribution, now))
        {
            last.Count++;
            last.LastAt = now;
            return (last, true);
        }
        var t = new CustomerTouch
        {
            CustomerId = customerId, At = now, LastAt = now, Attribution = AttributionRules.Serialize(attribution), CreatedByEmployeeId = v.Employee?.Id,
            CreatedByName = v.Name, Note = string.IsNullOrWhiteSpace(note) ? null : note.Trim(),
        };
        db.CustomerTouches.Add(t);
        if (notify) await NotifyOwnerAsync(db, notifier, dir, customerId, attribution, v, ct);
        return (t, false);
    }

    private static async Task NotifyOwnerAsync(SalesDbContext db, INotifier notifier, IEmployeeDirectory dir, Guid customerId, CustomerAttribution a, SalesViewer v,
        CancellationToken ct)
    {
        var c = await db.Customers.AsNoTracking().Where(x => x.Id == customerId).Select(x => new { x.Name, x.OwnerEmployeeId }).FirstOrDefaultAsync(ct);
        if (c is null || c.OwnerEmployeeId == v.Employee?.Id) return;
        if ((await dir.GetAsync(c.OwnerEmployeeId, ct))?.UserId is not { } uid) return;
        var via = string.Join(" / ", new[] { AttributionRules.ChannelLabel(a.Channel), a.Platform, a.Campaign }.Where(s => !string.IsNullOrEmpty(s)));
        try
        {
            await notifier.NotifyAsync(new NotificationRequest([uid], NotificationCategories.CustomerReturned, $"Khách {c.Name} quay lại",
                $"Qua {via} — {v.Name} ghi nhận.", NotificationTarget.SalesCustomer(customerId), SendEmail: false), ct);
        }
        catch (Exception) { /* lỗi gửi thông báo không làm hỏng thao tác chính */ }
    }

    internal static CustomerTouchDto ToDto(CustomerTouch t) =>
        new(t.Id, t.At, t.LastAt, t.Count, AttributionRules.Deserialize(t.Attribution), t.CreatedByName, t.Note);

    /// <summary>Ghi lượt quay lại cho khách (quyền như sửa khách).</summary>
    private static async Task<Results<Ok<TouchResult>, NotFound, ValidationProblem, ProblemHttpResult>> CreateAsync(Guid id, CreateTouch r, ClaimsPrincipal user,
        SalesDbContext db, SalesAccess access, INotifier notifier, IEmployeeDirectory dir, SalesClock clock, CancellationToken ct)
    {
        var v = await access.ViewerAsync(user, ct);
        var c = await db.Customers.AsNoTracking().Where(x => x.Id == id).Select(x => new { x.OwnerEmployeeId, x.MergedIntoId }).FirstOrDefaultAsync(ct);
        if (c is null || !v.CanSee(c.OwnerEmployeeId)) return TypedResults.NotFound();
        if (!v.CanEdit(c.OwnerEmployeeId)) return CustomerEndpoints.Forbidden();
        if (c.MergedIntoId is not null) return CustomerEndpoints.Merged();
        var val = new Validation().MaxLength(r.Note, 500, "note", "Ghi chú");
        var input = r.Attribution ?? new AttributionInput();
        var a = AttributionRules.Build(input, null, clock.Now);
        foreach (var (field, msg) in AttributionRules.Validate(input, a)) val.Add(field, msg);
        if (val.Failed) return val.Problem();
        var (t, merged) = await RecordAsync(db, notifier, dir, id, a, v, r.Note, clock.Now, notify: true, ct);
        await db.SaveChangesAsync(ct);
        return TypedResults.Ok(new TouchResult(t.Id, merged));
    }
}
