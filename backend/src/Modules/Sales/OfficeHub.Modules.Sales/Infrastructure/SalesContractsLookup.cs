using Microsoft.EntityFrameworkCore;
using OfficeHub.Modules.Notification.Contracts;
using OfficeHub.Modules.Organization.Contracts;
using OfficeHub.Modules.Sales.Contracts;
using OfficeHub.Modules.Sales.Domain;

namespace OfficeHub.Modules.Sales.Infrastructure;

internal sealed class SalesContractsLookup(SalesDbContext db, IEmployeeDirectory dir, IFinanceAccess finance, INotifier notifier, CollectedCalculator calc) : ISalesContractsLookup
{
    private async Task<List<SalesContractRef>> RefsAsync(IQueryable<SalesContract> q, CancellationToken ct)
    {
        var rows = await q.AsNoTracking().Select(c => new { c.Id, c.Code, c.Title, c.CustomerId, c.Status, c.BusinessLineId }).ToListAsync(ct);
        var names = await db.Customers.AsNoTracking().Where(x => rows.Select(r => r.CustomerId).Contains(x.Id)).ToDictionaryAsync(x => x.Id, x => x.Name, ct);
        return rows.Select(r => new SalesContractRef(r.Id, r.Code, r.Title, names.GetValueOrDefault(r.CustomerId, "?"), r.Status.ToString(), r.BusinessLineId)).ToList();
    }

    public async Task<SalesContractRef?> GetAsync(Guid contractId, CancellationToken ct = default) =>
        (await RefsAsync(db.Contracts.Where(c => c.Id == contractId), ct)).FirstOrDefault();

    public async Task<IReadOnlyList<SalesContractRef>> GetManyAsync(IReadOnlyCollection<Guid> contractIds, CancellationToken ct = default) =>
        contractIds.Count == 0 ? [] : await RefsAsync(db.Contracts.Where(c => contractIds.Contains(c.Id)), ct);

    public async Task<IReadOnlyList<SalesContractRef>> SearchActiveAsync(string? search, CancellationToken ct = default)
    {
        var q = db.Contracts.Where(c => c.Status == ContractStatus.Active);
        if (!string.IsNullOrWhiteSpace(search))
        {
            var p = OfficeHub.BuildingBlocks.Http.Like.Contains(search);
            q = q.Where(c => EF.Functions.ILike(c.Code, p) || EF.Functions.ILike(c.Title, p) || db.Customers.Any(x => x.Id == c.CustomerId && EF.Functions.ILike(x.Name, p)));
        }
        return await RefsAsync(q.OrderByDescending(c => c.SignedOn).ThenBy(c => c.Id).Take(30), ct);
    }

    public async Task<IReadOnlySet<Guid>> VisibleToAsync(Guid userId, IReadOnlyCollection<Guid> contractIds, CancellationToken ct = default)
    {
        if (contractIds.Count == 0) return new HashSet<Guid>();
        // Cùng quy tắc SalesViewer.CanSee: Xem tài chính thấy hết; còn lại người phụ trách + cấp quản lý của họ.
        if ((await finance.GetAsync(userId, ct)).Has(FinancePermission.View)) return contractIds.ToHashSet();
        if (await dir.GetByUserIdAsync(userId, ct) is not { IsActive: true } emp) return new HashSet<Guid>();
        var owners = (await dir.GetSubordinateIdsAsync(emp.Id, ct)).Append(emp.Id).ToList();
        return (await db.Contracts.AsNoTracking().Where(c => contractIds.Contains(c.Id) && owners.Contains(c.OwnerEmployeeId))
            .Select(c => c.Id).ToListAsync(ct)).ToHashSet();
    }

    public async Task<IReadOnlyList<InstallmentRef>> InstallmentsAsync(Guid contractId, CancellationToken ct = default) =>
        await db.Installments.AsNoTracking().Where(i => i.ContractId == contractId).OrderBy(i => i.Order)
            .Select(i => new InstallmentRef(i.Id, i.ContractId, i.Title, i.DueOn, i.Cancelled)).ToListAsync(ct);

    public async Task<DateOnly?> MarkAcceptedAsync(Guid installmentId, DateOnly acceptedOn, string milestoneTitle, string projectName, int attachmentCount = 0,
        CancellationToken ct = default)
    {
        var i = await db.Installments.FirstOrDefaultAsync(x => x.Id == installmentId, ct);
        if (i is null || i.Cancelled) return null;
        var c = await db.Contracts.AsNoTracking().FirstAsync(x => x.Id == i.ContractId, ct);
        DateOnly? before = null;
        if (i.DueOn > acceptedOn)
        {
            before = i.DueOn;
            i.DueOn = acceptedOn;
            ResetReminders(i); // để job nhắc lại theo hạn mới
            await db.SaveChangesAsync(ct);
        }
        await notifier.NotifyAsync(new NotificationRequest(await RecipientsAsync(c, ct), NotificationCategories.ReceivableDue, $"Đã nghiệm thu: {milestoneTitle} — đến hạn thu HĐ {c.Code}",
            $"Dự án {projectName} nghiệm thu ngày {acceptedOn:dd/MM/yyyy}. Đợt thu \"{i.Title}\" đến hạn {i.DueOn:dd/MM/yyyy}.{AcceptedFiles(attachmentCount)}", NotificationTarget.SalesReceivable(i.Id, c.Id)), ct);
        return before;
    }

    public async Task<UnacceptResult> UnmarkAcceptedAsync(Guid installmentId, DateOnly? restoreDueOn, DateOnly acceptedOn, string milestoneTitle, string projectName,
        string reason, CancellationToken ct = default)
    {
        var i = await db.Installments.Include(x => x.Collections).FirstOrDefaultAsync(x => x.Id == installmentId, ct);
        if (i is null || i.Cancelled) return UnacceptResult.NotLinked;
        // Chỉ lần thu còn hiệu lực ở sổ Finance (dòng thu đã huỷ ở sổ không tính) — như cột "Đã thu" của hợp đồng.
        if (SalesRules.UnacceptBlocked((await calc.ByInstallmentAsync([i], ct))[i.Id])) return UnacceptResult.Blocked;
        var c = await db.Contracts.AsNoTracking().FirstAsync(x => x.Id == i.ContractId, ct);
        if (SalesRules.DueAfterUnaccept(i.DueOn, acceptedOn, restoreDueOn) is { } due)
        {
            i.DueOn = due;
            ResetReminders(i);
            await db.SaveChangesAsync(ct);
        }
        await notifier.NotifyAsync(new NotificationRequest(await RecipientsAsync(c, ct), NotificationCategories.ReceivableDue, $"Đã huỷ nghiệm thu: {milestoneTitle} — HĐ {c.Code}",
            UnacceptedBody(projectName, i.Title, i.DueOn, reason), NotificationTarget.SalesReceivable(i.Id, c.Id)), ct);
        return UnacceptResult.Done;
    }

    /// <summary>Nội dung thông báo huỷ nghiệm thu gửi kế toán / người phụ trách HĐ (TEST-278).</summary>
    internal static string UnacceptedBody(string projectName, string installmentTitle, DateOnly dueOn, string reason) =>
        $"Dự án {projectName} huỷ nghiệm thu. Đợt thu \"{installmentTitle}\" hạn {dueOn:dd/MM/yyyy}. Lý do: {reason}";

    private static void ResetReminders(Installment i)
    {
        i.RemindedSoonAt = null; i.RemindedDueAt = null; i.LastOverdueRemindOn = null;
    }

    /// <summary>Kế toán (quyền Ghi sổ) + người phụ trách hợp đồng.</summary>
    private async Task<List<Guid>> RecipientsAsync(SalesContract c, CancellationToken ct)
    {
        var owner = (await dir.GetAsync(c.OwnerEmployeeId, ct))?.UserId;
        return (await finance.ListUserIdsAsync(FinancePermission.Record, ct)).Concat(owner is { } o ? [o] : []).Distinct().ToList();
    }

    /// <summary>Đuôi thông báo nghiệm thu khi mốc có biên bản / ảnh đính kèm (TEST-277); 0 tệp → rỗng.</summary>
    internal static string AcceptedFiles(int count) => count > 0 ? $" Kèm {count} tệp biên bản." : "";

    public async Task<IReadOnlyList<AppendixRef>> AppendicesOfChangeRequestsAsync(IReadOnlyCollection<Guid> changeRequestIds, CancellationToken ct = default)
    {
        if (changeRequestIds.Count == 0) return [];
        var rows = await db.Appendices.AsNoTracking().Where(a => a.ChangeRequestId != null && changeRequestIds.Contains(a.ChangeRequestId.Value) && !a.Cancelled)
            .Join(db.Contracts, a => a.ContractId, c => c.Id, (a, c) => new { a.Id, Cr = a.ChangeRequestId!.Value, a.Code, a.ContractId, ContractCode = c.Code, a.SignedOn })
            .ToListAsync(ct);
        return rows.Select(r => new AppendixRef(r.Id, r.Cr, r.Code, r.ContractId, r.ContractCode, r.SignedOn)).ToList();
    }

    public async Task NotifyChangeRequestApprovedAsync(IReadOnlyCollection<Guid> contractIds, string changeRequestCode, string changeRequestTitle, string projectName,
        CancellationToken ct = default)
    {
        var contracts = await db.Contracts.AsNoTracking().Where(c => contractIds.Contains(c.Id) && c.Status == ContractStatus.Active).ToListAsync(ct);
        if (contracts.Count == 0) return;
        var owners = new List<Guid>();
        foreach (var o in contracts.Select(c => c.OwnerEmployeeId).Distinct())
            if ((await dir.GetAsync(o, ct))?.UserId is { } u) owners.Add(u);
        var to = (await finance.ListUserIdsAsync(FinancePermission.Record, ct)).Concat(owners).Distinct().ToList();
        await notifier.NotifyAsync(new NotificationRequest(to, NotificationCategories.ChangeRequestApproved,
            $"Khách đồng ý thay đổi {changeRequestCode} — lập phụ lục", $"Dự án {projectName}: \"{changeRequestTitle}\". Lập phụ lục ở HĐ {string.Join(", ", contracts.Select(c => c.Code))}.",
            NotificationTarget.SalesContract(contracts[0].Id, contracts[0].CustomerId)), ct);
    }
}
