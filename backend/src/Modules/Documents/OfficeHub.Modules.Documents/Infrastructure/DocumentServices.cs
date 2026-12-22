using OfficeHub.BuildingBlocks.Hosting;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;
using OfficeHub.BuildingBlocks.Auth;
using OfficeHub.BuildingBlocks.Storage;
using OfficeHub.Modules.Approval.Contracts;
using OfficeHub.Modules.Documents.Domain;
using OfficeHub.Modules.Identity.Contracts;
using OfficeHub.Modules.Notification.Contracts;
using OfficeHub.Modules.Organization.Contracts;

namespace OfficeHub.Modules.Documents.Infrastructure;

internal sealed class DocumentPublishHandler(DocumentsDbContext db, AssetPublisher publisher, DocClock clock) : IApprovalHandler
{
    public string Type => ApprovalTypes.DocumentPublish;

    public async Task OnApprovedAsync(Guid subjectId, CancellationToken ct)
    {
        var a = await db.Assets.FirstOrDefaultAsync(x => x.Id == subjectId, ct);
        if (a is null || a.Status != AssetStatus.PendingApproval) return;
        await publisher.PublishAsync(a, ct);
    }

    public Task OnRejectedAsync(Guid subjectId, string? comment, CancellationToken ct) => BackToDraftAsync(subjectId, comment, ct);
    public Task OnCancelledAsync(Guid subjectId, CancellationToken ct) => BackToDraftAsync(subjectId, null, ct);

    private async Task BackToDraftAsync(Guid id, string? reason, CancellationToken ct)
    {
        var a = await db.Assets.FirstOrDefaultAsync(x => x.Id == id, ct);
        if (a is null || a.Status != AssetStatus.PendingApproval) return;
        a.Status = AssetStatus.Draft;
        a.RejectReason = reason;
        a.ApprovalRequestId = null;
        a.UpdatedAt = clock.Now;
        await db.SaveChangesAsync(ct);
    }
}

internal sealed class AssetPublisher(DocumentsDbContext db, DocumentAccess access, DocClock clock)
{
    public async Task PublishAsync(Asset a, CancellationToken ct)
    {
        var type = await db.DocTypes.FirstAsync(t => t.Id == a.DocTypeId, ct);
        var space = await access.SpaceAsync(a.SpaceKind, a.SpaceId, ct);
        var spaceCode = space?.Code ?? DocumentRules.SpaceCode(a.SpaceKind, null);
        var today = clock.Today;
        var seq = await db.NextAsync($"pub:{type.Code}:{spaceCode}:{today.Year}", ct);
        a.DocumentNumber = DocumentRules.DocumentNumber(seq, today.Year, type.Code, spaceCode);
        a.Status = AssetStatus.Published;
        a.PublishedAt = clock.Now;
        a.RejectReason = null;
        a.RetentionUntil = DocumentRules.RetentionUntil(today, type.RetentionYears);
        a.RetentionNotifiedAt = null;
        a.UpdatedAt = clock.Now;
        await db.SaveChangesAsync(ct);
    }
}

internal sealed class DocumentsMaintenanceJob(IServiceScopeFactory scopes, ILogger<DocumentsMaintenanceJob> log, JobMonitor monitor) : BackgroundService
{
    protected override async Task ExecuteAsync(CancellationToken stop)
    {
        var job = monitor.Register("documents.maintenance", "Kho tài liệu: hạn lưu trữ, dọn dẹp", TimeSpan.FromHours(1));
        await Task.Delay(TimeSpan.FromSeconds(45), stop);
        using var timer = new PeriodicTimer(TimeSpan.FromHours(1));
        do
        {
            try { await job.RunAsync(() => RunOnceAsync(stop)); }
            catch (Exception ex) when (!stop.IsCancellationRequested) { log.LogError(ex, "Lỗi khi bảo trì kho tài liệu"); }
        } while (await timer.WaitForNextTickAsync(stop));
    }

    internal async Task RunOnceAsync(CancellationToken ct)
    {
        using var scope = scopes.CreateScope();
        var sp = scope.ServiceProvider;
        var db = sp.GetRequiredService<DocumentsDbContext>();
        var clock = sp.GetRequiredService<DocClock>();
        var files = sp.GetRequiredService<IFileStorage>();

        var horizon = clock.Today.AddDays(DocumentRules.RetentionNoticeDays);
        var due = await db.Assets.Where(a => a.DeletedAt == null && a.DestroyedAt == null && a.RetentionUntil != null
                                             && a.RetentionUntil <= horizon && a.RetentionNotifiedAt == null)
            .OrderBy(a => a.RetentionUntil).ThenBy(a => a.Id).Take(200).ToListAsync(ct);
        if (due.Count > 0)
        {
            var accounts = sp.GetRequiredService<IAccountService>();
            var dir = sp.GetRequiredService<IEmployeeDirectory>();
            var notifier = sp.GetRequiredService<INotifier>();
            var hr = await accounts.ListByRoleAsync(Roles.Hr, ct);
            if (hr.Count == 0) hr = await accounts.ListByRoleAsync(Roles.Admin, ct);
            foreach (var a in due)
            {
                var to = hr.Select(x => x.Id).ToList();
                if (a.CustodianEmployeeId is { } cid && (await dir.GetAsync(cid, ct)) is { IsActive: true, UserId: { } cu }) to.Add(cu);
                var left = a.RetentionUntil!.Value.DayNumber - clock.Today.DayNumber;
                await notifier.NotifyAsync(new NotificationRequest(to, NotificationCategories.DocumentRetention,
                    $"Tài liệu {a.Code} {(left <= 0 ? "đã hết" : $"còn {left} ngày là hết")} hạn lưu trữ",
                    $"{a.Title}\nHạn lưu trữ: {a.RetentionUntil:dd/MM/yyyy}. Xem xét gia hạn hoặc huỷ tại Tài liệu → Quản trị.",
                    NotificationTarget.DocumentAsset(a.Id)), ct);
                a.RetentionNotifiedAt = clock.Now;
            }
            await db.SaveChangesAsync(ct);
            log.LogInformation("Đã nhắc {Count} tài liệu sắp hết hạn lưu trữ", due.Count);
        }

        var cutoff = clock.Now.AddDays(-DocumentRules.TrashDays);
        var trash = await db.Assets.Include(a => a.Versions).Where(a => a.DeletedAt != null && a.DeletedAt < cutoff)
            .OrderBy(a => a.DeletedAt).ThenBy(a => a.Id).Take(100).ToListAsync(ct);
        foreach (var a in trash)
        {
            foreach (var v in a.Versions.Where(v => v.FileKey is not null)) await files.DeleteAsync(v.FileKey!, ct);
            db.Assets.Remove(a);
        }
        if (trash.Count > 0) { await db.SaveChangesAsync(ct); log.LogInformation("Đã xoá hẳn {Count} tài liệu trong thùng rác", trash.Count); }

        var stale = clock.Now - DocumentRules.TicketCleanupAfter;
        var tickets = await db.UploadTickets.Where(t => t.CreatedAt < stale).OrderBy(t => t.CreatedAt).Take(200).ToListAsync(ct);
        foreach (var t in tickets) // S3 xoá key không tồn tại vẫn thành công
        {
            await files.DeleteAsync(t.FileKey, ct);
            await files.DeleteAsync(S3FileStorage.StagingPrefix + t.FileKey, ct);
        }
        if (tickets.Count > 0) { db.UploadTickets.RemoveRange(tickets); await db.SaveChangesAsync(ct); }
    }
}
