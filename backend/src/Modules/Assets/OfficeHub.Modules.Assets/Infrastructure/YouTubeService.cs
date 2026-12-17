using System.Collections.Concurrent;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;
using OfficeHub.BuildingBlocks.Configuration;
using OfficeHub.BuildingBlocks.Hosting;
using OfficeHub.Modules.Assets.Domain;

namespace OfficeHub.Modules.Assets.Infrastructure;

/// <summary>
/// Đồng bộ kênh YouTube (TEST-297): <c>channels.list</c> → <c>playlistItems.list</c> (playlist uploads) → <c>videos.list</c>, lấy
/// <see cref="YouTubeRules.MaxVideos"/> video mới nhất. Chỉ ghi DB khi lấy đủ thành công (lúc đó mới xoá video không còn trong kết quả); lỗi → ghi
/// <c>SyncError</c>, giữ số liệu cũ.
/// </summary>
internal sealed class YouTubeService(AssetsDbContext db, IYouTubeApi api, AssetClock clock, ILogger<YouTubeService> log)
{
    /// <summary>Kênh đang đồng bộ (giả định một instance Api) — chặn bấm dồn / job chạy trùng.</summary>
    private static readonly ConcurrentDictionary<Guid, byte> Syncing = new();

    public static bool IsSyncing(Guid accountId) => Syncing.ContainsKey(accountId);

    /// <summary>
    /// Tìm kênh trên YouTube theo handle / tên người dùng cũ / ID → (ID kênh, lỗi). Không có khoá → chỉ nhận ID (không gọi API). Nhập ID mà YouTube lỗi
    /// (hết quota, mạng…) → vẫn nhận ID; lần đồng bộ sau ghi lỗi vào <c>SyncError</c>.
    /// </summary>
    public async Task<(string? ChannelId, string? Error)> ResolveAsync(YouTubeChannelRef r, CancellationToken ct)
    {
        if (!api.HasKey) return r.Kind == YouTubeRefKind.ChannelId ? (r.Value, null) : (null, YouTubeRules.IdOnlyError);
        try
        {
            var c = await api.ChannelAsync(r, ct);
            return c is null ? (null, "Không tìm thấy kênh này trên YouTube") : (c.Id, null);
        }
        catch (YouTubeApiException ex) { return r.Kind == YouTubeRefKind.ChannelId ? (r.Value, null) : (null, ex.Message); }
    }

    /// <summary>Đồng bộ một kênh; null = thành công, khác null = lỗi (đã ghi vào <c>SyncError</c>). Kênh đang đồng bộ ở luồng khác → bỏ qua.</summary>
    public async Task<string?> SyncAsync(SocialAccount a, CancellationToken ct)
    {
        if (a.Platform != SocialPlatform.YouTube || a.ExternalId is not { } channelId) return "Không phải kênh YouTube";
        if (!api.HasKey) return YouTubeRules.NoApiKeyError;
        if (!Syncing.TryAdd(a.Id, 0)) return null;
        try
        {
            var row = await db.YouTubeChannels.FirstOrDefaultAsync(c => c.AccountId == a.Id, ct);
            if (row is null) db.YouTubeChannels.Add(row = new SocialYouTubeChannel { AccountId = a.Id });
            row.SyncAttemptedAt = clock.Now;
            try
            {
                var (channel, videos) = await FetchAsync(channelId, ct);
                await ApplyAsync(a.Id, row, channel, videos, ct);
                row.SyncError = null;
            }
            catch (YouTubeApiException ex)
            {
                row.SyncError = ex.Message;
            }
            await db.SaveChangesAsync(ct);
            return row.SyncError;
        }
        finally { Syncing.TryRemove(a.Id, out _); }
    }

    private async Task<(YtChannel Channel, List<YtVideo> Videos)> FetchAsync(string channelId, CancellationToken ct)
    {
        var channel = await api.ChannelAsync(new(YouTubeRefKind.ChannelId, channelId), ct)
            ?? throw new YouTubeApiException("Không tìm thấy kênh trên YouTube (kênh đã bị xoá / ẩn hoặc ID sai)");
        var ids = new List<string>();
        if (channel.UploadsPlaylistId is { } pl && channel.VideoCount is not 0)
        {
            string? token = null;
            do
            {
                var page = await api.PlaylistPageAsync(pl, token, ct);
                foreach (var id in page.VideoIds)
                    if (!ids.Contains(id) && ids.Count < YouTubeRules.MaxVideos) ids.Add(id);
                token = page.NextPageToken;
            } while (token is not null && ids.Count < YouTubeRules.MaxVideos);
        }
        var videos = new List<YtVideo>();
        foreach (var chunk in ids.Chunk(YouTubeRules.PageSize)) videos.AddRange(await api.VideosAsync(chunk, ct));
        return (channel, videos);
    }

    private async Task ApplyAsync(Guid accountId, SocialYouTubeChannel row, YtChannel c, List<YtVideo> videos, CancellationToken ct)
    {
        var now = clock.Now;
        row.Title = Cut(c.Title, 300);
        row.Handle = Cut(c.Handle, 100);
        row.Description = Cut(c.Description, 5000);
        row.ThumbnailUrl = Cut(c.ThumbnailUrl, 1000);
        row.BannerUrl = c.BannerUrl is { Length: <= 1000 } b ? b : null;
        row.PublishedAt = c.PublishedAt;
        row.SubscriberCount = c.SubscriberCount;
        row.ViewCount = c.ViewCount;
        row.VideoCount = c.VideoCount;
        row.UploadsPlaylistId = Cut(c.UploadsPlaylistId, 100);
        row.SyncedAt = now;

        // Số liệu theo ngày (TEST-301): một dòng / kênh / ngày giờ VN, lần đồng bộ sau trong ngày ghi đè
        var today = clock.Today;
        var stat = await db.YouTubeChannelStats.FirstOrDefaultAsync(s => s.AccountId == accountId && s.Date == today, ct);
        if (stat is null) db.YouTubeChannelStats.Add(stat = new SocialYouTubeChannelStat { AccountId = accountId, Date = today });
        stat.SubscriberCount = c.SubscriberCount;
        stat.ViewCount = c.ViewCount;
        stat.VideoCount = c.VideoCount;

        var existing = await db.YouTubeVideos.Where(v => v.AccountId == accountId).ToDictionaryAsync(v => v.VideoId, ct);
        var seen = new HashSet<string>();
        foreach (var v in videos)
        {
            if (!seen.Add(v.Id)) continue;
            if (!existing.TryGetValue(v.Id, out var e))
                db.YouTubeVideos.Add(e = new SocialYouTubeVideo { AccountId = accountId, VideoId = v.Id, Title = "" });
            e.Title = Cut(v.Title, 300)!;
            e.Description = Cut(v.Description, 5000);
            e.ThumbnailUrl = Cut(v.ThumbnailUrl, 1000);
            e.PublishedAt = v.PublishedAt;
            e.DurationSeconds = v.DurationSeconds;
            e.ViewCount = v.ViewCount;
            e.LikeCount = v.LikeCount;
            e.CommentCount = v.CommentCount;
            e.Tags = [.. v.Tags.Take(100).Select(t => Cut(t, 200)!)];
            e.SyncedAt = now;
        }
        // Lấy đủ thành công → video không còn (bị xoá / chuyển riêng tư / ra ngoài 500 video mới nhất) bỏ khỏi DB
        var gone = existing.Values.Where(e => !seen.Contains(e.VideoId)).ToList();
        db.YouTubeVideos.RemoveRange(gone);
        if (gone.Count > 0) log.LogInformation("Kênh {AccountId}: bỏ {Count} video không còn trên YouTube", accountId, gone.Count);
    }

    /// <summary>Đổi sang kênh khác → xoá số liệu (cả lịch sử theo ngày — TEST-301) + video của kênh cũ (chưa lưu; người gọi SaveChanges rồi đồng bộ lại).</summary>
    public async Task ClearAsync(Guid accountId, CancellationToken ct)
    {
        db.YouTubeVideos.RemoveRange(await db.YouTubeVideos.Where(v => v.AccountId == accountId).ToListAsync(ct));
        db.YouTubeChannelStats.RemoveRange(await db.YouTubeChannelStats.Where(s => s.AccountId == accountId).ToListAsync(ct));
        if (await db.YouTubeChannels.FirstOrDefaultAsync(c => c.AccountId == accountId, ct) is { } row) db.YouTubeChannels.Remove(row);
    }

    /// <summary>Kênh đang dùng → job đồng bộ định kỳ.</summary>
    public Task<List<Guid>> ChannelsToSyncAsync(CancellationToken ct) =>
        db.SocialAccounts.Where(a => a.Platform == SocialPlatform.YouTube && a.Status == SocialAccountStatus.Active && a.ExternalId != null)
            .OrderBy(a => a.Name).Select(a => a.Id).ToListAsync(ct);

    /// <summary>Job: đồng bộ một kênh (bỏ qua kênh đã ngừng dùng). null = thành công.</summary>
    public async Task<string?> SyncByIdAsync(Guid accountId, CancellationToken ct)
    {
        var a = await db.SocialAccounts.FirstOrDefaultAsync(x => x.Id == accountId && x.Platform == SocialPlatform.YouTube, ct);
        if (a is null || a.Status != SocialAccountStatus.Active) return null;
        return await SyncAsync(a, ct);
    }

    private static string? Cut(string? s, int max) => s is null ? null : s.Length <= max ? s : s[..max];
}

/// <summary>
/// Đồng bộ mọi kênh YouTube đang dùng mỗi <see cref="YouTubeRules.SyncInterval"/> (lần đầu 4 phút sau khởi động). Chưa có khoá → không làm gì.
/// Lỗi một kênh không chặn kênh khác (mỗi kênh một scope). <c>YouTube__SyncInterval</c> (chỉ dùng khi test) rút chu kỳ + lần chạy đầu.
/// </summary>
internal sealed class YouTubeSyncJob(IServiceScopeFactory scopes, IOptions<YouTubeSettings> settings, RuntimeConfig runtime, ILogger<YouTubeSyncJob> log,
    JobMonitor monitor)
    : BackgroundService
{
    protected override async Task ExecuteAsync(CancellationToken stop)
    {
        var testInterval = settings.Value.SyncInterval is { } t && t > TimeSpan.Zero ? t : (TimeSpan?)null;
        var interval = testInterval ?? YouTubeRules.SyncInterval;
        var job = monitor.Register("assets.youtube-sync", "Tài sản: đồng bộ kênh YouTube", interval);
        await Task.Delay(testInterval ?? YouTubeRules.SyncFirstDelay, stop);
        while (!stop.IsCancellationRequested)
        {
            try { await job.RunAsync(() => RunOnceAsync(stop)); }
            catch (Exception ex) when (!stop.IsCancellationRequested) { log.LogError(ex, "Lỗi khi đồng bộ kênh YouTube"); }
            await Task.Delay(interval, stop);
        }
    }

    internal async Task RunOnceAsync(CancellationToken ct)
    {
        if (runtime.YouTubeApiKey is null) return; // khoá đọc mỗi lượt (TEST-298): lưu trên trang là lượt sau chạy, không cần khởi động lại
        List<Guid> ids;
        using (var scope = scopes.CreateScope())
            ids = await scope.ServiceProvider.GetRequiredService<YouTubeService>().ChannelsToSyncAsync(ct);
        var failed = 0;
        foreach (var id in ids)
        {
            using var scope = scopes.CreateScope();
            try
            {
                if (await scope.ServiceProvider.GetRequiredService<YouTubeService>().SyncByIdAsync(id, ct) is { } err)
                {
                    failed++;
                    log.LogWarning("Đồng bộ kênh YouTube {AccountId} lỗi: {Error}", id, err);
                }
            }
            catch (Exception ex) when (!ct.IsCancellationRequested) { failed++; log.LogError(ex, "Lỗi khi đồng bộ kênh YouTube {AccountId}", id); }
        }
        if (failed > 0) throw new InvalidOperationException($"{failed}/{ids.Count} kênh YouTube đồng bộ lỗi (xem SyncError của kênh / log)");
    }
}
