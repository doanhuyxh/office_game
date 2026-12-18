using System.Security.Claims;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.AspNetCore.Routing;
using Microsoft.EntityFrameworkCore;
using OfficeHub.BuildingBlocks.Http;
using OfficeHub.Modules.Organization.Contracts;
using OfficeHub.Modules.Sales.Domain;
using OfficeHub.Modules.Sales.Infrastructure;

namespace OfficeHub.Modules.Sales.Features;

public sealed record MergeCustomer(Guid TargetId, string? Reason = null);
public sealed record MergeResult(Guid TargetId, string TargetCode, MergeCounts Moved);

/// <summary>
/// Gộp khách trùng (TEST-324): <c>POST /customers/{id}/merge</c> chuyển liên hệ, chăm sóc, lượt đến, cơ hội, báo giá, hợp đồng bán (kèm đợt thu / công nợ)
/// của khách <c>{id}</c> sang khách giữ lại; khách bị gộp ngừng + trỏ <c>MergedIntoId</c>. Chỉ Quản trị tài chính và phải xem được cả hai khách.
/// Không sửa sổ Finance (dòng thu ghi tên khách lúc thu). Không gộp ngược.
/// </summary>
internal static class CustomerMergeEndpoints
{
    public static void Map(RouteGroupBuilder g) => g.MapPost("/customers/{id:guid}/merge", MergeAsync);

    private static async Task<Results<Ok<MergeResult>, NotFound, ValidationProblem, ProblemHttpResult>> MergeAsync(Guid id, MergeCustomer r, ClaimsPrincipal user,
        SalesDbContext db, SalesAccess access, SalesClock clock, CancellationToken ct)
    {
        var v = await access.ViewerAsync(user, ct);
        var source = await db.Customers.FirstOrDefaultAsync(x => x.Id == id, ct);
        if (source is null || !v.CanSee(source.OwnerEmployeeId)) return TypedResults.NotFound();
        if (!v.Finance.Has(FinancePermission.Admin) || v.Employee is null)
            return CustomerEndpoints.Forbidden("Chỉ người có quyền Quản trị tài chính được gộp khách (gộp chuyển cả hợp đồng / công nợ)");
        var val = new Validation().MaxLength(r.Reason, 500, "reason", "Lý do");
        var target = r.TargetId == Guid.Empty ? null : await db.Customers.FirstOrDefaultAsync(x => x.Id == r.TargetId, ct);
        if (target is null || !v.CanSee(target.OwnerEmployeeId)) val.Add("targetId", "Không tìm thấy khách giữ lại");
        else if (CustomerMergeRules.Check(source, target) is { } err) val.Add("targetId", err);
        if (val.Failed) return val.Problem();

        var first = await db.CustomerTouches.Where(t => t.CustomerId == source.Id || t.CustomerId == target!.Id)
            .GroupBy(t => t.CustomerId).Select(g => new { g.Key, At = g.Min(t => t.At) }).ToDictionaryAsync(x => x.Key, x => x.At, ct);
        DateTimeOffset FirstAt(Customer c) => first.TryGetValue(c.Id, out var at) && at < c.CreatedAt ? at : c.CreatedAt;

        await using var tx = await db.Database.BeginTransactionAsync(ct);
        var targetHasPrimary = await db.Contacts.AnyAsync(x => x.CustomerId == target!.Id && x.IsPrimary, ct);
        var n = new MergeCounts(
            await db.Contacts.Where(x => x.CustomerId == source.Id)
                .ExecuteUpdateAsync(s => s.SetProperty(x => x.CustomerId, target!.Id).SetProperty(x => x.IsPrimary, x => x.IsPrimary && !targetHasPrimary), ct),
            await db.Activities.Where(x => x.CustomerId == source.Id).ExecuteUpdateAsync(s => s.SetProperty(x => x.CustomerId, target!.Id), ct),
            await db.CustomerTouches.Where(x => x.CustomerId == source.Id).ExecuteUpdateAsync(s => s.SetProperty(x => x.CustomerId, target!.Id), ct),
            await db.Opportunities.Where(x => x.CustomerId == source.Id).ExecuteUpdateAsync(s => s.SetProperty(x => x.CustomerId, target!.Id), ct),
            await db.Quotes.Where(x => x.CustomerId == source.Id).ExecuteUpdateAsync(s => s.SetProperty(x => x.CustomerId, target!.Id), ct),
            await db.Contracts.Where(x => x.CustomerId == source.Id).ExecuteUpdateAsync(s => s.SetProperty(x => x.CustomerId, target!.Id), ct));

        target!.Attribution = CustomerMergeRules.FirstAttribution(source, FirstAt(source), target, FirstAt(target));
        var sourceTax = source.TaxCode;
        var taken = CustomerMergeRules.FillBlanks(source, target);
        var movedTax = taken.Contains("MST");
        // MST unique: lưu lần 1 bỏ MST ở cả hai, lần 2 (cùng giao dịch) gán MST cho khách giữ lại
        if (movedTax) { source.TaxCode = null; target.TaxCode = null; }
        source.IsActive = false;
        source.MergedIntoId = target.Id;
        source.MergedAt = clock.Now;
        await db.SaveChangesAsync(ct);
        if (movedTax) target.TaxCode = sourceTax;

        db.Activities.Add(new Activity
        {
            CustomerId = target.Id, Kind = ActivityKind.Note, At = clock.Now, Content = CustomerMergeRules.NoteText(source, n, taken, r.Reason),
            CreatedByEmployeeId = v.Employee.Id, CreatedByName = v.Name,
        });
        await db.SaveChangesAsync(ct);
        await tx.CommitAsync(ct);
        return TypedResults.Ok(new MergeResult(target.Id, SalesRules.CustomerCode(target.Number), n));
    }
}
