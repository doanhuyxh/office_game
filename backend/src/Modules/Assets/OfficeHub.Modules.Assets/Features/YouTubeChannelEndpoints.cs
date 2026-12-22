using System.Security.Claims;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.AspNetCore.Routing;
using Microsoft.EntityFrameworkCore;
using OfficeHub.BuildingBlocks.Auth;
using OfficeHub.BuildingBlocks.Http;
using OfficeHub.Modules.Assets.Domain;
using OfficeHub.Modules.Assets.Infrastructure;
using OfficeHub.Modules.Notification.Contracts;
using OfficeHub.Modules.Organization.Contracts;

namespace OfficeHub.Modules.Assets.Features;

internal static class YouTubeChannelEndpoints
{
    private const string What = "kênh YouTube";

    public static void Map(RouteGroupBuilder g)
    {
        var yt = g.MapGroup($"{YouTubeRules.ApiPrefix}/channels");
        var hr = yt.MapGroup("").RequireAuthorization(AuthPolicies.Hr);
        hr.MapPost("", CreateAsync);
        hr.MapPut("/{id:guid}", UpdateAsync);
        hr.MapPost("/{id:guid}/assign", AssignAsync);
        hr.MapPost("/{id:guid}/return", ReturnAsync);
        hr.MapPost("/{id:guid}/status", StatusAsync);
        yt.MapGet("", ListAsync);
        yt.MapGet("/{id:guid}", GetAsync);
        yt.MapPost("/{id:guid}/sync", SyncAsync);
        yt.MapGet("/{id:guid}/videos", VideosAsync);
        yt.MapGet("/{id:guid}/stats", StatsAsync);
        yt.MapGet("/{id:guid}/videos/{videoId}", VideoAsync);
    }

    private static string? Clean(string? s) => string.IsNullOrWhiteSpace(s) ? null : s.Trim();

    private static IQueryable<SocialAccount> Channels(AssetsDbContext db) => db.SocialAccounts.Where(a => a.Platform == SocialPlatform.YouTube);

    private static async Task<(SocialAccount Account, Viewer Me)?> FindAsync(Guid id, ClaimsPrincipal user, AssetsDbContext db, AssetAccess access,
        CancellationToken ct)
    {
        var me = await access.ViewerAsync(user, ct);
        var a = await Channels(db).FirstOrDefaultAsync(x => x.Id == id, ct);
        if (a is null) return null;
        if (!me.IsHr && (me.Employee is null || a.HolderEmployeeId != me.Employee.Id)) return null;
        return (a, me);
    }

    private static YouTubeChannelDto ToDto(SocialAccount a, SocialYouTubeChannel? c, SocialYouTubeChannelStat? baseline,
        IReadOnlyDictionary<Guid, EmployeeRef> emps, IReadOnlyDictionary<Guid, DepartmentRef> depts)
    {
        var h = a.HolderEmployeeId is { } id ? emps.GetValueOrDefault(id) : null;
        return new(a.Id, a.Name, a.ExternalId ?? "", c?.Title, c?.Handle, c?.ThumbnailUrl, c?.SubscriberCount, c?.ViewCount, c?.VideoCount,
            a.OwnerDepartmentId, a.OwnerDepartmentId is { } d ? depts.GetValueOrDefault(d)?.Name : null, a.Status, a.HolderEmployeeId, h?.FullName, h?.Code,
            c?.SyncedAt, c?.SyncError, c?.BannerUrl, YouTubeRules.Growth(c?.SubscriberCount, baseline?.SubscriberCount),
            YouTubeRules.Growth(c?.ViewCount, baseline?.ViewCount), YouTubeRules.Growth(c?.VideoCount, baseline?.VideoCount));
    }

    private static async Task<Dictionary<Guid, SocialYouTubeChannelStat>> BaselinesAsync(AssetsDbContext db, List<Guid> ids, CancellationToken ct)
    {
        if (ids.Count == 0) return [];
        var latest = await db.YouTubeChannelStats.AsNoTracking().Where(s => ids.Contains(s.AccountId))
            .GroupBy(s => s.AccountId).Select(g => new { g.Key, Max = g.Max(s => s.Date) }).ToListAsync(ct);
        if (latest.Count == 0) return [];
        var from = latest.Min(x => x.Max).AddDays(-(YouTubeRules.GrowthWindowDays + YouTubeRules.GrowthBaselineSlackDays));
        var rows = await db.YouTubeChannelStats.AsNoTracking().Where(s => ids.Contains(s.AccountId) && s.Date >= from).ToListAsync(ct);
        var result = new Dictionary<Guid, SocialYouTubeChannelStat>();
        foreach (var g in rows.GroupBy(s => s.AccountId))
            if (YouTubeRules.GrowthBaselineDate(g.Select(s => s.Date)) is { } d) result[g.Key] = g.First(s => s.Date == d);
        return result;
    }

    private static async Task<Dictionary<Guid, DepartmentRef>> DeptsAsync(IEmployeeDirectory dir, CancellationToken ct) =>
        (await dir.ListDepartmentsAsync(ct)).ToDictionary(d => d.Id);

    private static async Task<Ok<YouTubeChannelListDto>> ListAsync(ClaimsPrincipal user, AssetsDbContext db, AssetAccess access, IEmployeeDirectory dir,
        IYouTubeApi api, CancellationToken ct)
    {
        var me = await access.ViewerAsync(user, ct);
        if (!me.IsHr && me.Employee is null) return TypedResults.Ok(new YouTubeChannelListDto(api.HasKey, []));
        var q = Channels(db).AsNoTracking();
        if (!me.IsHr) q = q.Where(a => a.HolderEmployeeId == me.Employee!.Id);
        var rows = await q.OrderBy(a => a.Status).ThenBy(a => a.Name).ToListAsync(ct);
        var emps = await access.EmployeesAsync(ct);
        var depts = await DeptsAsync(dir, ct);
        var ids = rows.Select(a => a.Id).ToList();
        var stats = await db.YouTubeChannels.AsNoTracking().Where(c => ids.Contains(c.AccountId)).ToDictionaryAsync(c => c.AccountId, ct);
        var baselines = await BaselinesAsync(db, ids, ct);
        return TypedResults.Ok(new YouTubeChannelListDto(api.HasKey,
            [.. rows.Select(a => ToDto(a, stats.GetValueOrDefault(a.Id), baselines.GetValueOrDefault(a.Id), emps, depts))]));
    }

    private static async Task<YouTubeChannelDetailDto> DetailAsync(SocialAccount a, Viewer me, AssetsDbContext db, AssetAccess access,
        IEmployeeDirectory dir, IYouTubeApi api, CancellationToken ct)
    {
        var emps = await access.EmployeesAsync(ct);
        var c = await db.YouTubeChannels.AsNoTracking().FirstOrDefaultAsync(x => x.AccountId == a.Id, ct);
        var history = await db.SocialAssignments.AsNoTracking().Where(x => x.AccountId == a.Id).OrderByDescending(x => x.AssignedAt).ToListAsync(ct);
        var since = a.HolderEmployeeId is null ? null : history.FirstOrDefault(x => x.ReturnedAt == null)?.AssignedAt;
        var baseline = (await BaselinesAsync(db, [a.Id], ct)).GetValueOrDefault(a.Id);
        return new(ToDto(a, c, baseline, emps, await DeptsAsync(dir, ct)), c?.Description, c?.PublishedAt, a.LoginHint, me.IsHr ? a.Note : null,
            YouTubeRules.ChannelUrl(a.ExternalId ?? ""), c?.SyncAttemptedAt, YouTubeService.IsSyncing(a.Id), api.HasKey, me.IsHr,
            api.HasKey && a.Status == SocialAccountStatus.Active, since, a.CreatedAt,
            me.IsHr
                ? [.. history.Select(x =>
                {
                    var e = emps.GetValueOrDefault(x.EmployeeId);
                    return new SocialAssignmentDto(x.Id, x.EmployeeId, e?.FullName ?? "(không rõ)", e?.Code ?? "", x.AssignedAt, x.AssignedByName,
                        x.AssignNote, x.ReturnedAt, x.ReturnedByName, x.ReturnNote);
                })]
                : []);
    }

    private static async Task<Results<Ok<YouTubeChannelDetailDto>, ProblemHttpResult>> GetAsync(Guid id, ClaimsPrincipal user, AssetsDbContext db,
        AssetAccess access, IEmployeeDirectory dir, IYouTubeApi api, CancellationToken ct) =>
        await FindAsync(id, user, db, access, ct) is { } f ? TypedResults.Ok(await DetailAsync(f.Account, f.Me, db, access, dir, api, ct)) : Problems.NotFound(What);

    private static async Task<(Validation V, string? ChannelId)> ValidateAsync(YouTubeChannelRequest r, SocialAccount? current, AssetsDbContext db,
        IEmployeeDirectory dir, YouTubeService yt, CancellationToken ct)
    {
        var v = new Validation()
            .Required(r.Name, "name", "Tên gọi nội bộ").MaxLength(r.Name?.Trim(), 200, "name", "Tên gọi nội bộ")
            .MaxLength(r.LoginHint?.Trim(), 200, "loginHint", "Email quản trị").MaxLength(r.Note?.Trim(), 2000, "note", "Ghi chú")
            .Required(r.Channel, "channel", "Kênh");
        if (r.OwnerDepartmentId is { } d && (await dir.ListDepartmentsAsync(ct)).All(x => x.Id != d)) v.Add("ownerDepartmentId", "Phòng ban không tồn tại");
        if (v.Has("channel")) return (v, null);
        var input = r.Channel!.Trim();
        string? channelId;
        if (current is not null && (input == current.ExternalId
            || (await db.YouTubeChannels.AsNoTracking().Where(c => c.AccountId == current.Id).Select(c => c.Handle).FirstOrDefaultAsync(ct)) is { } h
               && string.Equals(input, h, StringComparison.OrdinalIgnoreCase)))
            channelId = current.ExternalId;
        else
        {
            var (parsed, err) = YouTubeRules.ParseChannelRef(input);
            if (parsed is null) return (v.Add("channel", err!), null);
            (channelId, err) = await yt.ResolveAsync(parsed, ct);
            if (channelId is null) return (v.Add("channel", err!), null);
        }
        if (await Channels(db).AnyAsync(a => a.ExternalId == channelId && a.Id != (current == null ? Guid.Empty : current.Id), ct))
            v.Add("channel", "Kênh này đã được thêm");
        return (v, channelId);
    }

    private static async Task<Results<Ok<YouTubeChannelDetailDto>, ValidationProblem>> CreateAsync(YouTubeChannelRequest req, ClaimsPrincipal user,
        AssetsDbContext db, AssetAccess access, IEmployeeDirectory dir, YouTubeService yt, IYouTubeApi api, AssetClock clock, CancellationToken ct)
    {
        var (v, channelId) = await ValidateAsync(req, null, db, dir, yt, ct);
        if (v.Failed) return v.Problem();
        var a = new SocialAccount
        {
            Platform = SocialPlatform.YouTube, Name = req.Name!.Trim(), ExternalId = channelId, LoginHint = Clean(req.LoginHint),
            OwnerDepartmentId = req.OwnerDepartmentId, Note = Clean(req.Note), Status = SocialAccountStatus.Active, CreatedAt = clock.Now,
        };
        db.SocialAccounts.Add(a);
        await db.SaveChangesAsync(ct);
        if (api.HasKey) await yt.SyncAsync(a, ct);
        return TypedResults.Ok(await DetailAsync(a, await access.ViewerAsync(user, ct), db, access, dir, api, ct));
    }

    private static async Task<Results<Ok<YouTubeChannelDetailDto>, ValidationProblem, ProblemHttpResult>> UpdateAsync(Guid id, YouTubeChannelRequest req,
        ClaimsPrincipal user, AssetsDbContext db, AssetAccess access, IEmployeeDirectory dir, YouTubeService yt, IYouTubeApi api, AssetClock clock,
        CancellationToken ct)
    {
        var a = await Channels(db).FirstOrDefaultAsync(x => x.Id == id, ct);
        if (a is null) return Problems.NotFound(What);
        var (v, channelId) = await ValidateAsync(req, a, db, dir, yt, ct);
        if (v.Failed) return v.Problem();
        var changed = channelId != a.ExternalId;
        if (changed) await yt.ClearAsync(a.Id, ct);
        a.ExternalId = channelId;
        a.Name = req.Name!.Trim();
        a.LoginHint = Clean(req.LoginHint);
        a.OwnerDepartmentId = req.OwnerDepartmentId;
        a.Note = Clean(req.Note);
        a.UpdatedAt = clock.Now;
        await db.SaveChangesAsync(ct);
        if (changed && api.HasKey && a.Status == SocialAccountStatus.Active) await yt.SyncAsync(a, ct);
        return TypedResults.Ok(await DetailAsync(a, await access.ViewerAsync(user, ct), db, access, dir, api, ct));
    }

    private static async Task<Results<Ok<YouTubeChannelDetailDto>, ProblemHttpResult>> SyncAsync(Guid id, ClaimsPrincipal user, AssetsDbContext db,
        AssetAccess access, IEmployeeDirectory dir, YouTubeService yt, IYouTubeApi api, AssetClock clock, CancellationToken ct)
    {
        if (await FindAsync(id, user, db, access, ct) is not { } f) return Problems.NotFound(What);
        if (!api.HasKey) return Problems.Conflict(YouTubeRules.NoApiKeyError);
        if (f.Account.Status != SocialAccountStatus.Active) return Problems.Conflict("Kênh đã ngừng dùng");
        if (YouTubeService.IsSyncing(f.Account.Id)) return Problems.Conflict("Kênh đang được đồng bộ, thử lại sau ít phút");
        var last = await db.YouTubeChannels.AsNoTracking().Where(c => c.AccountId == f.Account.Id).Select(c => c.SyncAttemptedAt).FirstOrDefaultAsync(ct);
        if (YouTubeRules.CooldownLeft(last, clock.Now) is { } left) return Problems.Conflict($"Vừa đồng bộ xong, thử lại sau {left} giây");
        await yt.SyncAsync(f.Account, ct);
        return TypedResults.Ok(await DetailAsync(f.Account, f.Me, db, access, dir, api, ct));
    }

    private static async Task<Results<Ok<PagedResult<YouTubeVideoDto>>, ValidationProblem, ProblemHttpResult>> VideosAsync(Guid id, int? page,
        int? pageSize, string? search, string? sort, ClaimsPrincipal user, AssetsDbContext db, AssetAccess access, CancellationToken ct)
    {
        if (await FindAsync(id, user, db, access, ct) is not { } f) return Problems.NotFound(What);
        if (!YouTubeRules.IsValidSort(sort)) return new Validation().Add("sort", "Sắp xếp chỉ nhận newest hoặc views").Problem();
        var q = db.YouTubeVideos.AsNoTracking().Where(v => v.AccountId == f.Account.Id);
        if (Clean(search) is { } s)
        {
            var like = Like.Contains(s);
            q = q.Where(v => EF.Functions.ILike(v.Title, like));
        }
        q = sort == "views"
            ? q.OrderByDescending(v => v.ViewCount ?? -1).ThenByDescending(v => v.PublishedAt).ThenBy(v => v.Id)
            : q.OrderByDescending(v => v.PublishedAt).ThenBy(v => v.Id);
        var rows = await q.ToPagedAsync(page ?? 1, pageSize, ct);
        return TypedResults.Ok(rows.Map(ToDto));
    }

    private static async Task<Results<Ok<List<YouTubeChannelStatDto>>, ProblemHttpResult>> StatsAsync(Guid id, int? days, ClaimsPrincipal user,
        AssetsDbContext db, AssetAccess access, CancellationToken ct)
    {
        if (await FindAsync(id, user, db, access, ct) is not { } f) return Problems.NotFound(What);
        var q = db.YouTubeChannelStats.AsNoTracking().Where(s => s.AccountId == f.Account.Id);
        if (await q.OrderByDescending(s => s.Date).Select(s => (DateOnly?)s.Date).FirstOrDefaultAsync(ct) is not { } last) return TypedResults.Ok(new List<YouTubeChannelStatDto>());
        var from = last.AddDays(-(YouTubeRules.ClampStatsDays(days) - 1));
        var rows = await q.Where(s => s.Date >= from).OrderBy(s => s.Date)
            .Select(s => new YouTubeChannelStatDto(s.Date, s.SubscriberCount, s.ViewCount, s.VideoCount)).ToListAsync(ct);
        return TypedResults.Ok(rows);
    }

    private static YouTubeVideoDto ToDto(SocialYouTubeVideo v) =>
        new(v.VideoId, v.Title, v.ThumbnailUrl, v.PublishedAt, v.DurationSeconds, v.ViewCount, v.LikeCount, v.CommentCount);

    private static async Task<Results<Ok<YouTubeVideoDetailDto>, ProblemHttpResult>> VideoAsync(Guid id, string videoId, ClaimsPrincipal user,
        AssetsDbContext db, AssetAccess access, CancellationToken ct)
    {
        if (await FindAsync(id, user, db, access, ct) is not { } f) return Problems.NotFound(What);
        var v = await db.YouTubeVideos.AsNoTracking().FirstOrDefaultAsync(x => x.AccountId == f.Account.Id && x.VideoId == videoId, ct);
        if (v is null) return Problems.NotFound("video");
        var title = await db.YouTubeChannels.AsNoTracking().Where(c => c.AccountId == f.Account.Id).Select(c => c.Title).FirstOrDefaultAsync(ct);
        return TypedResults.Ok(new YouTubeVideoDetailDto(ToDto(v), v.Description, v.Tags, YouTubeRules.VideoUrl(v.VideoId), v.SyncedAt, title));
    }

    private static async Task<Results<Ok<YouTubeChannelDetailDto>, ValidationProblem, ProblemHttpResult>> AssignAsync(Guid id, AssignRequest req,
        ClaimsPrincipal user, AssetsDbContext db, AssetAccess access, AssetOps ops, IEmployeeDirectory dir, IYouTubeApi api, AssetClock clock,
        CancellationToken ct)
    {
        var a = await Channels(db).FirstOrDefaultAsync(x => x.Id == id, ct);
        if (a is null) return Problems.NotFound(What);
        var v = new Validation().Required(req.EmployeeId?.ToString(), "employeeId", "Nhân viên").MaxLength(req.Note?.Trim(), 1000, "note", "Ghi chú");
        if (v.Failed) return v.Problem();
        var emp = await dir.GetAsync(req.EmployeeId!.Value, ct);
        if (SocialRules.CannotAssign(a.Status, a.HolderEmployeeId, emp is { IsActive: true }) is { } err)
            return emp is { IsActive: true } ? Problems.Conflict(err) : new Validation().Add("employeeId", err).Problem();
        var me = await access.ViewerAsync(user, ct);
        db.SocialAssignments.Add(new SocialAccountAssignment
        {
            AccountId = a.Id, EmployeeId = emp!.Id, AssignedAt = clock.Now, AssignedByName = me.Name, AssignNote = Clean(req.Note),
        });
        a.HolderEmployeeId = emp.Id;
        a.UpdatedAt = clock.Now;
        await db.SaveChangesAsync(ct);
        await ops.NotifyEmployeeAsync(emp.Id, NotificationCategories.AssetAssigned, $"Bạn được bàn giao kênh YouTube \"{a.Name}\"",
            "Xem số liệu kênh và danh sách video ở Tài sản → Của tôi.", email: true, target: NotificationTarget.YoutubeChannel(a.Id));
        return TypedResults.Ok(await DetailAsync(a, me, db, access, dir, api, ct));
    }

    private static async Task<Results<Ok<YouTubeChannelDetailDto>, ProblemHttpResult>> ReturnAsync(Guid id, ReturnRequest req, ClaimsPrincipal user,
        AssetsDbContext db, AssetAccess access, AssetOps ops, IEmployeeDirectory dir, IYouTubeApi api, AssetClock clock, CancellationToken ct)
    {
        var a = await Channels(db).FirstOrDefaultAsync(x => x.Id == id, ct);
        if (a is null) return Problems.NotFound(What);
        if (a.HolderEmployeeId is not { } holder) return Problems.Conflict("Kênh chưa giao cho ai");
        var me = await access.ViewerAsync(user, ct);
        foreach (var x in await db.SocialAssignments.Where(x => x.AccountId == a.Id && x.ReturnedAt == null).ToListAsync(ct))
        {
            x.ReturnedAt = clock.Now;
            x.ReturnedByName = me.Name;
            x.ReturnNote = Clean(req.Note);
        }
        a.HolderEmployeeId = null;
        a.UpdatedAt = clock.Now;
        await db.SaveChangesAsync(ct);
        await ops.NotifyEmployeeAsync(holder, NotificationCategories.AssetReturned, $"Kênh YouTube \"{a.Name}\" đã được thu hồi",
            "Bạn không còn xem số liệu và video của kênh này trên OfficeHub.", email: false, target: NotificationTarget.YoutubeChannel(a.Id));
        return TypedResults.Ok(await DetailAsync(a, me, db, access, dir, api, ct));
    }

    private static async Task<Results<Ok<YouTubeChannelDetailDto>, ProblemHttpResult>> StatusAsync(Guid id, SocialStatusRequest req, ClaimsPrincipal user,
        AssetsDbContext db, AssetAccess access, IEmployeeDirectory dir, IYouTubeApi api, AssetClock clock, CancellationToken ct)
    {
        var a = await Channels(db).FirstOrDefaultAsync(x => x.Id == id, ct);
        if (a is null) return Problems.NotFound(What);
        if (!Enum.IsDefined(req.Status)) return Problems.Conflict("Trạng thái không hợp lệ");
        var me = await access.ViewerAsync(user, ct);
        if (a.Status != req.Status)
        {
            if (req.Status == SocialAccountStatus.Disabled && SocialRules.CannotDisable(a.HolderEmployeeId) is { } err) return Problems.Conflict(err);
            a.Status = req.Status;
            a.UpdatedAt = clock.Now;
            await db.SaveChangesAsync(ct);
        }
        return TypedResults.Ok(await DetailAsync(a, me, db, access, dir, api, ct));
    }
}
