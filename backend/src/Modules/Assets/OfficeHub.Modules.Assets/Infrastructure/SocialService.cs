using System.Collections.Concurrent;
using System.Security.Cryptography;
using System.Threading.Channels;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;
using OfficeHub.BuildingBlocks.Auth;
using OfficeHub.BuildingBlocks.Hosting;
using OfficeHub.BuildingBlocks.Security;
using OfficeHub.BuildingBlocks.Storage;
using OfficeHub.Modules.Assets.Domain;
using OfficeHub.Modules.Identity.Contracts;
using OfficeHub.Modules.Notification.Contracts;

namespace OfficeHub.Modules.Assets.Infrastructure;

internal sealed class SocialPublishSignal
{
    private readonly Channel<bool> _ch = Channel.CreateBounded<bool>(new BoundedChannelOptions(1) { FullMode = BoundedChannelFullMode.DropWrite });
    public void Poke() => _ch.Writer.TryWrite(true);
    public ValueTask<bool> WaitAsync(CancellationToken ct) => _ch.Reader.WaitToReadAsync(ct);
    public void Drain() { while (_ch.Reader.TryRead(out _)) { } }
}

internal enum PagePostAction { Hide, Unhide, Delete }

internal sealed class SocialService(AssetsDbContext db, IFacebookGraph graph, IFieldEncryptor enc, IFileStorage files, AssetClock clock, AssetOps ops,
    IAccountService accounts, AssetAccess access, ILogger<SocialService> log)
{
    public async Task<string?> CheckAndSyncAsync(SocialAccount a, CancellationToken ct)
    {
        if (a.TokenEncrypted is null) return "Chưa nhập token";
        var token = enc.Decrypt(a.TokenEncrypted);
        var now = clock.Now;
        a.TokenCheckedAt = now;
        try
        {
            var me = await graph.MeAsync(token, ct);
            var pages = await graph.PagesAsync(token, ct);
            a.TokenStatus = SocialTokenStatus.Valid;
            a.TokenError = null;
            a.TokenOwnerName = Trim(me.Name, 200);
            a.PagesSyncedAt = now;
            var existing = await db.SocialPages.Where(p => p.AccountId == a.Id).ToListAsync(ct);
            foreach (var fp in pages)
            {
                var p = existing.FirstOrDefault(x => x.ExternalId == fp.Id);
                if (p is null)
                {
                    p = new SocialPage { AccountId = a.Id, ExternalId = Trim(fp.Id, 50)!, Name = "" };
                    db.SocialPages.Add(p);
                    existing.Add(p);
                }
                p.Name = Trim(fp.Name, 300) ?? fp.Id;
                p.Category = Trim(fp.Category, 200);
                p.Link = Trim(fp.Link, 500);
                p.PictureUrl = Trim(fp.PictureUrl, 2000);
                if (!SamePageToken(p.TokenEncrypted, fp.AccessToken))
                    p.TokenEncrypted = string.IsNullOrEmpty(fp.AccessToken) ? null : enc.Encrypt(fp.AccessToken);
                p.IsActive = true;
                p.SyncedAt = now;
            }
            var seen = pages.Select(p => p.Id).ToHashSet();
            foreach (var p in existing.Where(p => !seen.Contains(p.ExternalId))) { p.IsActive = false; p.SyncedAt = now; }
            await SyncPermissionsAsync(a, token, ct);
            await db.SaveChangesAsync(ct);
            return null;
        }
        catch (Exception ex) when (ex is GraphException or HttpRequestException or TaskCanceledException && !ct.IsCancellationRequested)
        {
            if (ex is GraphException g && SocialRules.MarksTokenInvalid(g.Error.HttpStatus, g.Error.Code))
            {
                await MarkTokenInvalidAsync(a, g.Error.Message, ct);
                return g.Error.Message;
            }
            await db.SaveChangesAsync(ct);
            return ex is GraphException t ? t.Error.Message : "Không kết nối được Facebook";
        }
    }

    public Task<List<Guid>> AccountsToCheckAsync(CancellationToken ct) =>
        db.SocialAccounts.Where(a => a.Platform == SocialPlatform.Facebook && a.Status == SocialAccountStatus.Active && a.TokenEncrypted != null).OrderBy(a => a.Name).Select(a => a.Id).ToListAsync(ct);

    public async Task<bool> CheckAccountAsync(Guid accountId, CancellationToken ct)
    {
        var a = await db.SocialAccounts.FirstOrDefaultAsync(x => x.Id == accountId && x.Platform == SocialPlatform.Facebook, ct);
        if (a is null || a.Status != SocialAccountStatus.Active || a.TokenEncrypted is null) return false;
        return await CheckAndSyncAsync(a, ct) is null;
    }

    private static readonly ConcurrentDictionary<Guid, byte> SyncingPages = new();

    public static bool IsSyncingPosts(Guid pageId) => SyncingPages.ContainsKey(pageId);

    public Task<List<Guid>> PagesToSyncAsync(Guid accountId, CancellationToken ct) =>
        db.SocialPages.Where(p => p.AccountId == accountId && p.IsActive && p.TokenEncrypted != null).OrderBy(p => p.Name).Select(p => p.Id).ToListAsync(ct);

    public async Task SyncPagePostsAsync(Guid pageId, CancellationToken ct)
    {
        var page = await db.SocialPages.FirstOrDefaultAsync(p => p.Id == pageId, ct);
        if (page is not null) await SyncPagePostsAsync(page, ct);
    }

    public async Task SyncPagePostsAsync(SocialPage page, CancellationToken ct)
    {
        if (!SyncingPages.TryAdd(page.Id, 0)) return;
        try
        {
            if (!page.IsActive || page.TokenEncrypted is null)
            {
                page.PostsSyncError = !page.IsActive ? "Trang không còn trong BM" : "Chưa có page token — kiểm tra quyền System User rồi đồng bộ lại BM";
                await db.SaveChangesAsync(ct);
                return;
            }
            try
            {
                var posts = await graph.PagePostsAsync(page.ExternalId, enc.Decrypt(page.TokenEncrypted), SocialRules.PagePostsLimit, ct);
                await UpsertPostsAsync(page, posts, ct);
                page.PostsSyncedAt = clock.Now;
                page.PostsSyncError = null;
                await db.SaveChangesAsync(ct);
            }
            catch (GraphException g)
            {
                page.PostsSyncError = Trim(g.Error.Message, 1000);
                var account = SocialRules.IsTokenError(g.Error.Code) ? await db.SocialAccounts.FirstOrDefaultAsync(a => a.Id == page.AccountId, ct) : null;
                if (account is not null) await MarkTokenInvalidAsync(account, g.Error.Message, ct);
                else await db.SaveChangesAsync(ct);
            }
            catch (Exception ex) when (ex is HttpRequestException or TaskCanceledException && !ct.IsCancellationRequested)
            {
                page.PostsSyncError = "Không kết nối được Facebook";
                await db.SaveChangesAsync(ct);
            }
        }
        finally { SyncingPages.TryRemove(page.Id, out _); }
    }

    private async Task UpsertPostsAsync(SocialPage page, List<FbPagePost> posts, CancellationToken ct)
    {
        var now = clock.Now;
        var ids = posts.Select(p => p.Id).Distinct().ToList();
        var existing = await db.SocialPagePosts.Where(x => x.PageId == page.Id && ids.Contains(x.ExternalPostId)).ToDictionaryAsync(x => x.ExternalPostId, ct);
        var targets = (await db.SocialTargets.AsNoTracking().Where(t => t.PageId == page.Id && t.ExternalPostId != null && ids.Contains(t.ExternalPostId))
            .Select(t => new { t.Id, t.ExternalPostId }).ToListAsync(ct)).DistinctBy(t => t.ExternalPostId).ToDictionary(t => t.ExternalPostId!, t => t.Id);
        foreach (var fp in posts.DistinctBy(p => p.Id))
        {
            if (!existing.TryGetValue(fp.Id, out var row))
            {
                row = new SocialPagePost { PageId = page.Id, ExternalPostId = Trim(fp.Id, 100)! };
                db.SocialPagePosts.Add(row);
            }
            else if (row.DeletedAt is not null) continue;
            if (fp.IsHidden is { } hidden && hidden != row.IsHidden)
            {
                row.IsHidden = hidden;
                row.HiddenAt = null;
                row.HiddenByName = null;
            }
            row.Message = string.IsNullOrWhiteSpace(fp.Message) ? null : fp.Message;
            row.CreatedTime = fp.CreatedTime;
            row.Permalink = Trim(fp.Permalink, 1000);
            row.PictureUrl = Trim(fp.PictureUrl, 2000);
            row.StatusType = Trim(fp.StatusType, 50);
            row.ReactionCount = fp.Reactions;
            row.CommentCount = fp.Comments;
            row.ShareCount = fp.Shares;
            row.SyncedAt = now;
            if (targets.TryGetValue(fp.Id, out var tid)) row.PostTargetId = tid;
        }
    }

    public async Task<string?> ModeratePagePostAsync(SocialPage page, SocialPagePost row, PagePostAction action, string byName, CancellationToken ct)
    {
        if (action == PagePostAction.Delete && row.DeletedAt is not null) return null;
        if (SocialRules.CannotModeratePagePost(page.IsActive, page.TokenEncrypted is not null, row.DeletedAt is not null) is { } blocked) return blocked;
        var token = enc.Decrypt(page.TokenEncrypted!);
        try
        {
            if (action == PagePostAction.Delete) await graph.DeletePostAsync(row.ExternalPostId, token, ct);
            else await graph.SetPostHiddenAsync(row.ExternalPostId, token, action == PagePostAction.Hide, ct);
        }
        catch (GraphException g) when (SocialRules.IsPostGone(g.Error.HttpStatus, g.Error.Code, g.Error.Subcode))
        {
            await MarkDeletedAsync(page, row, action == PagePostAction.Delete ? byName : null, ct);
            return action == PagePostAction.Delete ? null : "Bài đã bị xoá trên Facebook — đã bỏ khỏi danh sách";
        }
        catch (GraphException g)
        {
            if (!SocialRules.IsTokenError(g.Error.Code)) return SocialRules.ModerationError(g.Error.Code, g.Error.Message);
            var account = await db.SocialAccounts.FirstAsync(a => a.Id == page.AccountId, ct);
            await MarkTokenInvalidAsync(account, g.Error.Message, ct);
            return $"Token BM không còn dùng được ({g.Error.Message}) — HR cần cập nhật token tại Tài sản → MXH";
        }
        catch (Exception ex) when (ex is HttpRequestException or TaskCanceledException && !ct.IsCancellationRequested)
        {
            return "Không kết nối được Facebook — thử lại sau";
        }

        switch (action)
        {
            case PagePostAction.Hide:
                row.IsHidden = true;
                row.HiddenAt = clock.Now;
                row.HiddenByName = Trim(byName, 200);
                break;
            case PagePostAction.Unhide:
                row.IsHidden = false;
                row.HiddenAt = null;
                row.HiddenByName = null;
                break;
            default:
                await MarkDeletedAsync(page, row, byName, ct);
                return null;
        }
        await db.SaveChangesAsync(ct);
        return null;
    }

    internal async Task MarkDeletedAsync(SocialPage page, SocialPagePost row, string? byName, CancellationToken ct)
    {
        row.DeletedAt = clock.Now;
        row.DeletedByName = Trim(byName, 200);
        row.PostTargetId ??= await db.SocialTargets.AsNoTracking().Where(t => t.PageId == page.Id && t.ExternalPostId == row.ExternalPostId)
            .Select(t => (Guid?)t.Id).FirstOrDefaultAsync(ct);
        await db.SaveChangesAsync(ct);
    }

    private async Task SyncPermissionsAsync(SocialAccount a, string token, CancellationToken ct)
    {
        try
        {
            var fresh = SocialRules.SerializePermissions(await graph.PermissionsAsync(token, ct));
            if (!SocialRules.SamePermissions(a.TokenPermissions, fresh)) a.TokenPermissions = fresh;
            a.TokenPermissionsError = null;
        }
        catch (Exception ex) when (ex is GraphException or HttpRequestException or TaskCanceledException && !ct.IsCancellationRequested)
        {
            a.TokenPermissions = null;
            a.TokenPermissionsError = Trim("Không lấy được danh sách quyền: " + (ex is GraphException g ? g.Error.Message : "không kết nối được Facebook"), 500);
        }
    }

    public Task<int> CancelPendingAsync(Guid accountId, Guid? authorEmployeeId, string reason, string byName, CancellationToken ct)
    {
        var now = clock.Now;
        var pageIds = db.SocialPages.Where(p => p.AccountId == accountId).Select(p => p.Id);
        var q = db.SocialTargets.Where(t => pageIds.Contains(t.PageId) && t.Status == SocialTargetStatus.Pending);
        if (authorEmployeeId is { } e) q = q.Where(t => db.SocialPosts.Any(p => p.Id == t.PostId && p.AuthorEmployeeId == e));
        return q.ExecuteUpdateAsync(s => s.SetProperty(t => t.Status, SocialTargetStatus.Cancelled).SetProperty(t => t.CancelledAt, now)
            .SetProperty(t => t.CancelledByName, byName).SetProperty(t => t.Error, reason), ct);
    }

    public async Task<int> FailStuckAsync(CancellationToken ct)
    {
        var cutoff = clock.Now - SocialRules.StuckAfter;
        var stuck = await (from t in db.SocialTargets
                           join p in db.SocialPosts on t.PostId equals p.Id
                           join pg in db.SocialPages on t.PageId equals pg.Id
                           where t.Status == SocialTargetStatus.Publishing && t.StartedAt < cutoff
                           select new { t.Id, PostId = p.Id, p.AuthorUserId, PageName = pg.Name }).AsNoTracking().ToListAsync(ct);
        var n = 0;
        foreach (var x in stuck)
        {
            var changed = await db.SocialTargets.Where(t => t.Id == x.Id && t.Status == SocialTargetStatus.Publishing && t.StartedAt < cutoff)
                .ExecuteUpdateAsync(s => s.SetProperty(t => t.Status, SocialTargetStatus.Failed).SetProperty(t => t.Error, SocialRules.StuckError), ct);
            if (changed == 0) continue;
            n++;
            await NotifyFailedAsync(x.AuthorUserId, x.PostId, x.PageName, SocialRules.StuckError, ct);
        }
        return n;
    }

    public async Task<int> PurgeStaleMediaAsync(CancellationToken ct)
    {
        var stale = SocialRules.StaleMedia(clock.Now);
        var total = 0;
        for (var round = 0; round < 50; round++)
        {
            var n = await UploadCleanup.PurgeAsync(db.SocialMedia, stale, m => m.CreatedAt, m => m.FileKey, files, db, ct);
            total += n;
            if (n == 0) break;
        }
        return total;
    }

    public Task<List<Guid>> DueTargetIdsAsync(int take, CancellationToken ct)
    {
        var now = clock.Now;
        return db.SocialTargets.Where(t => t.Status == SocialTargetStatus.Pending && t.DueAt <= now).OrderBy(t => t.DueAt).Select(t => t.Id)
            .Take(take).ToListAsync(ct);
    }

    public async Task<bool> PublishTargetAsync(Guid targetId, CancellationToken ct)
    {
        var now = clock.Now;
        var claimed = await db.SocialTargets.Where(t => t.Id == targetId && t.Status == SocialTargetStatus.Pending && t.DueAt <= now)
            .ExecuteUpdateAsync(s => s.SetProperty(t => t.Status, SocialTargetStatus.Publishing).SetProperty(t => t.StartedAt, now)
                .SetProperty(t => t.Attempts, t => t.Attempts + 1), ct);
        if (claimed == 0) return false;

        try { await PublishClaimedAsync(targetId, ct); }
        catch (Exception ex) when (!ct.IsCancellationRequested)
        {
            log.LogError(ex, "Lỗi ngoài dự kiến khi đăng đích {TargetId}", targetId);
            await FailUnexpectedAsync(targetId, ct);
        }
        return true;
    }

    private async Task PublishClaimedAsync(Guid targetId, CancellationToken ct)
    {
        var t = await db.SocialTargets.FirstAsync(x => x.Id == targetId, ct);
        var post = await db.SocialPosts.AsNoTracking().FirstAsync(p => p.Id == t.PostId, ct);
        var page = await db.SocialPages.AsNoTracking().FirstAsync(p => p.Id == t.PageId, ct);
        var account = await db.SocialAccounts.FirstAsync(a => a.Id == page.AccountId, ct);

        string? blocker = account.Status != SocialAccountStatus.Active ? "BM đã ngừng dùng"
            : !page.IsActive ? "Trang không còn trong BM (đồng bộ lại để kiểm tra)"
            : page.TokenEncrypted is null ? "Chưa có quyền đăng lên trang này — kiểm tra quyền của System User trong BM rồi đồng bộ lại"
            : null;
        if (blocker is not null)
        {
            await FailAsync(t, post, page, blocker, ct);
            return;
        }

        try
        {
            var media = await db.SocialMedia.AsNoTracking().Where(m => m.PostId == post.Id && m.Ready).OrderBy(m => m.SortOrder).ToListAsync(ct);
            var refs = new List<FbMediaRef>();
            foreach (var m in media) refs.Add(new(m.Kind, await files.GetDownloadUrlAsync(m.FileKey, SocialRules.FetchUrlTtl)));
            var r = await graph.PublishAsync(page.ExternalId, enc.Decrypt(page.TokenEncrypted!), post.Message, post.Link, refs, ct);
            t.Status = SocialTargetStatus.Published;
            t.PublishedAt = clock.Now;
            t.ExternalPostId = Trim(r.Id, 100);
            t.Permalink = Trim(r.Permalink, 1000);
            t.Error = null;
            await db.SaveChangesAsync(ct);
        }
        catch (GraphException ex)
        {
            var kind = SocialRules.ClassifyPublishError(ex.Error.HttpStatus, ex.Error.Code);
            if (kind == SocialPublishError.Retry && t.Attempts < SocialRules.MaxAttempts)
                await RetryLaterAsync(t, ex.Error.Message, ct);
            else
            {
                if (SocialRules.IsTokenError(ex.Error.Code)) await MarkTokenInvalidAsync(account, ex.Error.Message, ct);
                await FailAsync(t, post, page, kind == SocialPublishError.Unknown ? $"{SocialRules.UnknownResultError} ({ex.Error.Message})" : ex.Error.Message, ct);
            }
        }
        catch (TaskCanceledException) when (!ct.IsCancellationRequested)
        {
            await FailAsync(t, post, page, $"{SocialRules.UnknownResultError} (Facebook phản hồi quá lâu)", ct);
        }
        catch (HttpRequestException)
        {
            if (t.Attempts < SocialRules.MaxAttempts) await RetryLaterAsync(t, "Không kết nối được Facebook", ct);
            else await FailAsync(t, post, page, "Không kết nối được Facebook", ct);
        }
    }

    private async Task FailUnexpectedAsync(Guid targetId, CancellationToken ct)
    {
        try
        {
            db.ChangeTracker.Clear();
            var changed = await db.SocialTargets.Where(t => t.Id == targetId && t.Status == SocialTargetStatus.Publishing)
                .ExecuteUpdateAsync(s => s.SetProperty(t => t.Status, SocialTargetStatus.Failed).SetProperty(t => t.Error, SocialRules.SystemPublishError), ct);
            if (changed == 0) return;
            var x = await (from t in db.SocialTargets
                           join p in db.SocialPosts on t.PostId equals p.Id
                           join pg in db.SocialPages on t.PageId equals pg.Id
                           where t.Id == targetId
                           select new { PostId = p.Id, p.AuthorUserId, PageName = pg.Name }).AsNoTracking().FirstAsync(ct);
            await NotifyFailedAsync(x.AuthorUserId, x.PostId, x.PageName, SocialRules.SystemPublishError, ct);
        }
        catch (Exception ex) when (!ct.IsCancellationRequested)
        {
            log.LogError(ex, "Không ghi được lỗi cho đích {TargetId} — để job xử lý đích kẹt", targetId);
        }
    }

    private async Task RetryLaterAsync(SocialPostTarget t, string error, CancellationToken ct)
    {
        t.Status = SocialTargetStatus.Pending;
        t.DueAt = clock.Now + SocialRules.Backoff(t.Attempts);
        t.Error = Trim($"Thử lại lần {t.Attempts + 1}: {error}", 1000);
        await db.SaveChangesAsync(ct);
    }

    private async Task FailAsync(SocialPostTarget t, SocialPost post, SocialPage page, string error, CancellationToken ct)
    {
        t.Status = SocialTargetStatus.Failed;
        t.Error = Trim(error, 1000);
        await db.SaveChangesAsync(ct);
        await NotifyFailedAsync(post.AuthorUserId, post.Id, page.Name, error, ct);
    }

    private Task NotifyFailedAsync(Guid authorUserId, Guid postId, string pageName, string error, CancellationToken ct) =>
        ops.NotifyUsersAsync([authorUserId], NotificationCategories.SocialPost, $"Đăng bài lên \"{pageName}\" thất bại",
            $"{error} Xem tại Đăng bài MXH.", email: false, target: NotificationTarget.SocialPost(postId));

    internal async Task MarkTokenInvalidAsync(SocialAccount a, string error, CancellationToken ct)
    {
        var was = a.TokenStatus;
        a.TokenStatus = SocialTokenStatus.Invalid;
        a.TokenError = Trim(error, 1000);
        a.TokenCheckedAt = clock.Now;
        await db.SaveChangesAsync(ct);
        if (!SocialRules.ShouldAlertTokenInvalid(was)) return;
        var hr = await accounts.ListByRoleAsync(Roles.Hr, ct);
        var admins = await accounts.ListByRoleAsync(Roles.Admin, ct);
        Guid? holder = a.HolderEmployeeId is { } h && (await access.EmployeesAsync(ct)).GetValueOrDefault(h) is { IsActive: true, UserId: { } u } ? u : null;
        var to = SocialRules.TokenAlertRecipients(holder, hr.Select(x => x.Id), admins.Select(x => x.Id));
        await ops.NotifyUsersAsync(to, NotificationCategories.SocialPost, $"Token BM \"{a.Name}\" không còn dùng được",
            $"{error} HR cần tạo token System User mới và cập nhật tại Tài sản → MXH.", email: true, target: NotificationTarget.SocialAccount(a.Id));
    }

    private bool SamePageToken(string? stored, string? fresh)
    {
        if (string.IsNullOrEmpty(fresh)) return stored is null;
        if (stored is null || !enc.IsCurrent(stored)) return false;
        try { return enc.Decrypt(stored) == fresh; }
        catch (CryptographicException) { return false; }
    }

    private static string? Trim(string? s, int max) => string.IsNullOrWhiteSpace(s) ? null : s.Length <= max ? s.Trim() : s[..max];
}

internal sealed class SocialTokenCheckJob(IServiceScopeFactory scopes, IOptions<FacebookSettings> settings, ILogger<SocialTokenCheckJob> log,
    JobMonitor monitor) : BackgroundService
{
    protected override async Task ExecuteAsync(CancellationToken stop)
    {
        var testInterval = settings.Value.TokenCheckInterval is { } t && t > TimeSpan.Zero ? t : (TimeSpan?)null;
        var interval = testInterval ?? SocialRules.TokenCheckInterval;
        var job = monitor.Register("assets.social-token-check", "Tài sản: kiểm tra token Facebook BM", interval);
        await Task.Delay(testInterval ?? SocialRules.TokenCheckFirstDelay, stop);
        while (!stop.IsCancellationRequested)
        {
            try { await job.RunAsync(() => RunOnceAsync(stop)); }
            catch (Exception ex) when (!stop.IsCancellationRequested) { log.LogError(ex, "Lỗi khi kiểm tra token Facebook BM"); }
            await Task.Delay(interval, stop);
        }
    }

    internal async Task RunOnceAsync(CancellationToken ct)
    {
        List<Guid> ids;
        using (var scope = scopes.CreateScope())
            ids = await scope.ServiceProvider.GetRequiredService<SocialService>().AccountsToCheckAsync(ct);
        var failed = 0;
        foreach (var id in ids)
        {
            List<Guid> pages = [];
            using (var scope = scopes.CreateScope())
            {
                try
                {
                    var social = scope.ServiceProvider.GetRequiredService<SocialService>();
                    if (await social.CheckAccountAsync(id, ct)) pages = await social.PagesToSyncAsync(id, ct);
                }
                catch (Exception ex) when (!ct.IsCancellationRequested) { failed++; log.LogError(ex, "Lỗi khi kiểm tra token BM {AccountId}", id); }
            }
            foreach (var pageId in pages)
            {
                using var scope = scopes.CreateScope();
                try { await scope.ServiceProvider.GetRequiredService<SocialService>().SyncPagePostsAsync(pageId, ct); }
                catch (Exception ex) when (!ct.IsCancellationRequested) { failed++; log.LogError(ex, "Lỗi khi đồng bộ bài trang {PageId}", pageId); }
            }
        }
        if (failed > 0) throw new InvalidOperationException($"{failed} lỗi khi kiểm tra token BM / đồng bộ bài trang (xem log)");
    }
}

internal sealed class SocialMediaCleanupJob(IServiceScopeFactory scopes, IOptions<FacebookSettings> settings, ILogger<SocialMediaCleanupJob> log,
    JobMonitor monitor) : BackgroundService
{
    protected override async Task ExecuteAsync(CancellationToken stop)
    {
        var testInterval = settings.Value.MediaCleanupInterval is { } t && t > TimeSpan.Zero ? t : (TimeSpan?)null;
        var interval = testInterval ?? SocialRules.MediaCleanupInterval;
        var job = monitor.Register("assets.social-media-cleanup", "Tài sản: dọn ảnh / video đăng bài MXH không dùng", interval);
        await Task.Delay(testInterval ?? TimeSpan.FromMinutes(5), stop);
        while (!stop.IsCancellationRequested)
        {
            try
            {
                await job.RunAsync(async () =>
                {
                    using var scope = scopes.CreateScope();
                    var n = await scope.ServiceProvider.GetRequiredService<SocialService>().PurgeStaleMediaAsync(stop);
                    if (n > 0) log.LogInformation("Đã dọn {Count} ảnh / video đăng bài không dùng", n);
                });
            }
            catch (Exception ex) when (!stop.IsCancellationRequested) { log.LogError(ex, "Lỗi khi dọn ảnh / video đăng bài"); }
            await Task.Delay(interval, stop);
        }
    }
}

internal sealed class SocialPublishJob(IServiceScopeFactory scopes, SocialPublishSignal signal, ILogger<SocialPublishJob> log, JobMonitor monitor)
    : BackgroundService
{
    private static readonly TimeSpan Interval = TimeSpan.FromSeconds(30);

    protected override async Task ExecuteAsync(CancellationToken stop)
    {
        var job = monitor.Register("assets.social-publish", "Tài sản: đăng bài mạng xã hội (Facebook)", Interval);
        await Task.Delay(TimeSpan.FromSeconds(10), stop);
        while (!stop.IsCancellationRequested)
        {
            try { await job.RunAsync(() => RunOnceAsync(stop)); }
            catch (Exception ex) when (!stop.IsCancellationRequested) { log.LogError(ex, "Lỗi khi đăng bài mạng xã hội"); }
            using var wait = CancellationTokenSource.CreateLinkedTokenSource(stop);
            wait.CancelAfter(Interval);
            try { await signal.WaitAsync(wait.Token); }
            catch (OperationCanceledException) when (!stop.IsCancellationRequested) { }
            signal.Drain();
        }
    }

    internal async Task RunOnceAsync(CancellationToken ct)
    {
        using (var scope = scopes.CreateScope())
            await scope.ServiceProvider.GetRequiredService<SocialService>().FailStuckAsync(ct);
        for (var round = 0; round < 10; round++)
        {
            List<Guid> due;
            using (var scope = scopes.CreateScope())
                due = await scope.ServiceProvider.GetRequiredService<SocialService>().DueTargetIdsAsync(20, ct);
            if (due.Count == 0) return;
            foreach (var id in due)
            {
                using var scope = scopes.CreateScope();
                try { await scope.ServiceProvider.GetRequiredService<SocialService>().PublishTargetAsync(id, ct); }
                catch (Exception ex) when (!ct.IsCancellationRequested) { log.LogError(ex, "Lỗi khi đăng đích {TargetId}", id); }
            }
        }
    }
}
