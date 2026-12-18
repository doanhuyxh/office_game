using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging.Abstractions;
using Microsoft.Extensions.Options;
using OfficeHub.BuildingBlocks.Auditing;
using OfficeHub.BuildingBlocks.Configuration;
using OfficeHub.BuildingBlocks.Security;
using OfficeHub.Modules.Assets.Domain;
using OfficeHub.Modules.Assets.Infrastructure;

namespace OfficeHub.Modules.Assets.Tests;

/// <summary>
/// Đồng bộ BM lặp lại với cùng dữ liệu không ghi nhật ký "Sửa SocialAccount" (TEST-327): quyền jsonb so theo nội dung,
/// mốc giờ đồng bộ [AuditIgnore], token trang không mã hoá lại.
/// </summary>
public class SocialSyncAuditTests
{
    private sealed class Sink : IChangeAuditSink
    {
        public List<ChangeRecord> Records { get; } = [];
        public void Enqueue(ChangeRecord record) => Records.Add(record);
    }

    /// <summary>Mã hoá giả: mỗi lần mã hoá ra chuỗi khác (như AES-GCM có nonce ngẫu nhiên).</summary>
    private sealed class Enc : IFieldEncryptor
    {
        public int Encrypted { get; private set; }
        public string Encrypt(string plain) { Encrypted++; return $"v1:{Guid.NewGuid():N}:{plain}"; }
        public string Decrypt(string token) => token[(token.LastIndexOf(':') + 1)..];
    }

    private sealed class Graph : IFacebookGraph
    {
        public List<SocialTokenPermission> Permissions { get; set; } =
            [new("pages_show_list", "granted"), new("pages_manage_posts", "granted"), new("business_management", "granted")];
        public Task<FbMe> MeAsync(string token, CancellationToken ct) => Task.FromResult(new FbMe("1", "System User"));
        public Task<List<FbPage>> PagesAsync(string token, CancellationToken ct) =>
            Task.FromResult(new List<FbPage> { new("p1", "Trang A", "Công ty", "https://fb.com/a", "https://img/a.png", "page-token-a") });
        public Task<List<SocialTokenPermission>> PermissionsAsync(string token, CancellationToken ct) => Task.FromResult(Permissions.ToList());
        public Task<List<FbPagePost>> PagePostsAsync(string pageId, string pageToken, int limit, CancellationToken ct) => throw new NotSupportedException();
        public Task SetPostHiddenAsync(string postId, string pageToken, bool hidden, CancellationToken ct) => throw new NotSupportedException();
        public Task DeletePostAsync(string postId, string pageToken, CancellationToken ct) => throw new NotSupportedException();
        public Task<FbCommentPage> CommentsAsync(string objectId, string pageToken, bool topLevel, string? after, int limit, CancellationToken ct) =>
            throw new NotSupportedException();
        public Task<string> ReplyCommentAsync(string commentId, string pageToken, string message, CancellationToken ct) => throw new NotSupportedException();
        public Task<FbPublished> PublishAsync(string pageId, string pageToken, string message, string? link, IReadOnlyList<FbMediaRef> media,
            CancellationToken ct) => throw new NotSupportedException();
    }

    private static (AssetsDbContext Db, SocialService Svc, Graph Graph, Enc Enc, Sink Sink) Create()
    {
        var sink = new Sink();
        var sp = new ServiceCollection().AddSingleton<IChangeAuditSink>(sink).BuildServiceProvider();
        var db = new AssetsDbContext(new DbContextOptionsBuilder<AssetsDbContext>().UseInMemoryDatabase(Guid.NewGuid().ToString())
            .AddInterceptors(new AuditSaveChangesInterceptor(sp, TimeProvider.System)).Options);
        var graph = new Graph();
        var enc = new Enc();
        var clock = new AssetClock(TimeProvider.System, Options.Create(new OfficeSettings()));
        var svc = new SocialService(db, graph, enc, null!, clock, null!, null!, null!, NullLogger<SocialService>.Instance);
        return (db, svc, graph, enc, sink);
    }

    /// <summary>Giả lập Postgres jsonb: giá trị đọc lại có khoá sắp lại (status trước permission) + dấu cách.</summary>
    private static void NormalizeLikeJsonb(AssetsDbContext db, SocialAccount a)
    {
        var perms = SocialRules.ParsePermissions(a.TokenPermissions)!;
        var stored = "[" + string.Join(", ", perms.Select(p => $"{{\"status\": \"{p.Status}\", \"permission\": \"{p.Permission}\"}}")) + "]";
        var prop = db.Entry(a).Property(x => x.TokenPermissions);
        prop.CurrentValue = stored;
        prop.OriginalValue = stored;
        prop.IsModified = false;
    }

    [Fact]
    public async Task Sync_twice_same_data_records_nothing_then_permission_change_records_only_permissions()
    {
        var (db, svc, graph, enc, sink) = Create();
        var a = new SocialAccount { Name = "BM Công ty", TokenEncrypted = "v1:x:system-token" };
        db.SocialAccounts.Add(a);
        await db.SaveChangesAsync();

        Assert.Null(await svc.CheckAndSyncAsync(a, default));
        Assert.Equal(1, enc.Encrypted);
        NormalizeLikeJsonb(db, a);
        sink.Records.Clear();

        Assert.Null(await svc.CheckAndSyncAsync(a, default));
        Assert.Null(await svc.CheckAndSyncAsync(a, default));
        Assert.Empty(sink.Records);
        Assert.Equal(1, enc.Encrypted); // token trang không đổi → không mã hoá lại
        Assert.NotNull(a.TokenCheckedAt);
        Assert.NotNull(a.PagesSyncedAt);

        graph.Permissions = [.. graph.Permissions.Where(p => p.Permission != "pages_manage_posts")];
        Assert.Null(await svc.CheckAndSyncAsync(a, default));
        var rec = Assert.Single(sink.Records);
        Assert.Equal(("SocialAccount", "Modified"), (rec.Entity, rec.Action));
        var change = Assert.Single(rec.Changes);
        Assert.Equal("TokenPermissions", change.Field);
        Assert.DoesNotContain("pages_manage_posts", change.New);
    }
}
