using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Diagnostics;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.FileProviders;
using Microsoft.Extensions.Hosting;
using OfficeHub.BuildingBlocks.Storage;
using OfficeHub.Modules.Chat.Domain;
using OfficeHub.Modules.Chat.Infrastructure;
using OfficeHub.Modules.Organization.Contracts;

namespace OfficeHub.Modules.Chat.Tests;

/// <summary>
/// TEST-287: xoá lịch sử trò chuyện — xoá mềm theo mốc <c>Seq</c> cho mọi thành viên. Quyền theo loại hội thoại, mốc + tin hệ thống,
/// idempotent, và mọi đường đọc đi qua <see cref="ChatStore.AfterClear"/> (danh sách, chưa đọc, @nhắc, kho, tệp). DB = EF InMemory
/// (khoá dòng <c>FOR UPDATE</c> chỉ chạy trên Postgres — e2e DB tạm). Kiểm quyền HTTP 403 / 404 thật ở e2e <c>chat-settings-e2e.ts</c>.
/// </summary>
public class ChatClearHistoryTests
{
    private static readonly DateTimeOffset T0 = new(2026, 12, 10, 3, 0, 0, TimeSpan.Zero);
    private static readonly Guid Alice = Guid.Parse("00000000-0000-0000-0000-00000000000a"),
        Bob = Guid.Parse("00000000-0000-0000-0000-00000000000b"),
        Carol = Guid.Parse("00000000-0000-0000-0000-00000000000c");

    // ---------------- Quyền ----------------

    [Theory]
    [InlineData(ConversationType.Direct, false, false, true)]   // 1-1: một trong hai người (người thứ ba bị 404 trước đó)
    [InlineData(ConversationType.Group, true, false, true)]     // nhóm: chủ nhóm
    [InlineData(ConversationType.Group, false, true, false)]    // nhóm: thành viên thường, kể cả HR → 403
    [InlineData(ConversationType.Room, false, false, false)]    // kênh phòng: chỉ HR
    [InlineData(ConversationType.Room, false, true, true)]
    [InlineData(ConversationType.Office, false, false, false)]  // Toàn văn phòng: chỉ HR
    [InlineData(ConversationType.Office, false, true, true)]
    public void Who_can_clear_by_conversation_type(ConversationType type, bool isOwner, bool isHr, bool expected) =>
        Assert.Equal(expected, ChatHistoryRules.CanClear(type, Alice, isOwner ? Alice : Bob, isHr));

    [Fact]
    public void Group_without_owner_cannot_be_cleared() =>
        Assert.False(ChatHistoryRules.CanClear(ConversationType.Group, Alice, null, isHr: true));

    [Theory]
    [InlineData(5, null, true)]
    [InlineData(5, 5L, false)]
    [InlineData(6, 5L, true)]
    public void Visible_only_after_mark(long seq, long? cleared, bool expected) => Assert.Equal(expected, ChatHistoryRules.IsVisible(seq, cleared));

    // ---------------- Đặt mốc ----------------

    [Fact]
    public async Task Clear_sets_mark_writes_system_message_and_is_idempotent()
    {
        using var db = NewDb();
        var c = Direct(db);
        Msg(db, c, Alice, "chào");
        var last = Msg(db, c, Bob, "chào lại");
        db.SaveChanges();
        var history = new ChatHistory(db, new Clock());

        var done = await history.ClearAsync(c, Alice, "Alice", default);
        Assert.NotNull(done);
        Assert.Equal(last.Seq, done.ClearedSeq);
        Assert.Equal((last.Seq, Alice), (c.ClearedSeq, c.ClearedBy));
        Assert.NotNull(c.ClearedAt);
        Assert.Equal("Alice đã xoá lịch sử trò chuyện", done.SystemMessage.Text);
        Assert.Equal(Guid.Empty, done.SystemMessage.SenderId);
        Assert.True(done.SystemMessage.Seq > done.ClearedSeq); // tin hệ thống nằm sau mốc nên vẫn hiện
        Assert.Equal(done.SystemMessage.Text, c.LastPreview);
        Assert.Equal(3, db.Messages.Count(m => m.ConversationId == c.Id)); // không xoá dòng tin nào (2 tin + 1 tin hệ thống)

        // Gọi lại khi chưa có tin mới của người → không làm gì (endpoint 204), không thêm tin hệ thống
        Assert.Null(await history.ClearAsync(c, Bob, "Bob", default));
        Assert.Equal(last.Seq, c.ClearedSeq);
        Assert.Single(db.Messages.Where(m => m.ConversationId == c.Id && m.SenderId == Guid.Empty));

        // Có tin mới → xoá được lần nữa, mốc tiến tới tin mới
        var fresh = Msg(db, c, Bob, "tin mới");
        db.SaveChanges();
        var again = await history.ClearAsync(c, Bob, "Bob", default);
        Assert.Equal(fresh.Seq, again!.ClearedSeq);
    }

    [Fact]
    public async Task Empty_conversation_has_nothing_to_clear()
    {
        using var db = NewDb();
        var c = Direct(db);
        Assert.Null(await new ChatHistory(db, new Clock()).ClearAsync(c, Alice, "Alice", default));
        Assert.Null(c.ClearedSeq);
    }

    // ---------------- Mọi đường đọc lọc theo mốc ----------------

    [Fact]
    public async Task Every_read_path_hides_messages_before_mark_and_shows_new_ones()
    {
        using var db = NewDb();
        var g = Group(db, Alice, Bob, Carol);
        var other = Group(db, Alice, Bob);
        var old = Msg(db, g, Alice, "@NV2 xem https://a.test/x", ("anh.png", true), ("bao-cao.pdf", false));
        old.MentionedUserIds = [Bob];
        var otherMsg = Msg(db, other, Alice, "nhóm khác https://b.test");
        db.SaveChanges();
        var store = Store(db);

        Assert.Equal(1, (await store.UnreadAsync(Bob, [g.Id], default))[g.Id]);
        Assert.Equal(1, (await store.UnreadMentionsAsync(Bob, [g.Id], default))[g.Id]);

        var done = await new ChatHistory(db, new Clock()).ClearAsync(g, Alice, "Alice", default);

        // Danh sách tin + tìm + tải tệp / chuyển tiếp / sửa / cảm xúc (đều tra qua Visible / MessagesWithDetails)
        var visible = store.MessagesWithDetails().Where(m => m.ConversationId == g.Id).Select(m => m.Id).ToList();
        Assert.Equal([done!.SystemMessage.Id], visible);
        Assert.False(store.Visible().Any(m => m.Id == old.Id));
        Assert.True(store.Visible().Any(m => m.Id == otherMsg.Id)); // hội thoại khác không bị ảnh hưởng

        // Chưa đọc: chỉ còn tin hệ thống (seq > mốc); @nhắc trước mốc không còn tính
        Assert.Equal(1, (await store.UnreadAsync(Bob, [g.Id], default))[g.Id]);
        Assert.False((await store.UnreadMentionsAsync(Bob, [g.Id], default)).ContainsKey(g.Id));

        // Kho: rỗng ở cả 3 loại; hội thoại khác còn link
        foreach (var kind in Enum.GetValues<LibraryKind>())
            Assert.Empty((await Library(db, g, Bob, kind))!.Items);
        Assert.Single((await Library(db, other, Bob, LibraryKind.Links))!.Items);

        // Tin gửi sau mốc hiện bình thường ở mọi đường
        var after = Msg(db, g, Carol, "@NV2 sau khi xoá https://c.test", ("moi.png", true));
        after.MentionedUserIds = [Bob];
        db.SaveChanges();
        Assert.Contains(after.Id, store.MessagesWithDetails().Where(m => m.ConversationId == g.Id).Select(m => m.Id).ToList());
        Assert.Equal(2, (await store.UnreadAsync(Bob, [g.Id], default))[g.Id]);
        Assert.Equal(1, (await store.UnreadMentionsAsync(Bob, [g.Id], default))[g.Id]);
        Assert.Equal("moi.png", Assert.Single((await Library(db, g, Bob, LibraryKind.Media))!.Items).Attachment!.FileName);
        Assert.Equal("https://c.test", Assert.Single((await Library(db, g, Bob, LibraryKind.Links))!.Items).Url);
        Assert.Empty((await Library(db, g, Bob, LibraryKind.Files))!.Items);
    }

    // ---------------- Hạ tầng test ----------------

    private sealed class Clock : TimeProvider
    {
        private int _ticks;
        public override DateTimeOffset GetUtcNow() => T0.AddHours(1).AddSeconds(Interlocked.Increment(ref _ticks));
    }

    private static ChatDbContext NewDb() =>
        new(new DbContextOptionsBuilder<ChatDbContext>().UseInMemoryDatabase($"chat-clear-{Guid.NewGuid()}").AddInterceptors(new Identity()).Options);

    /// <summary>InMemory không sinh cột identity ngoài khoá — giả lập <c>Seq</c> tăng dần khi lưu tin mới (như Postgres).</summary>
    private sealed class Identity : SaveChangesInterceptor
    {
        private long _next;

        public override InterceptionResult<int> SavingChanges(DbContextEventData e, InterceptionResult<int> result)
        {
            foreach (var entry in e.Context!.ChangeTracker.Entries<Message>().Where(x => x.State == EntityState.Added && x.Entity.Seq == 0))
                entry.Entity.Seq = ++_next;
            return result;
        }

        public override ValueTask<InterceptionResult<int>> SavingChangesAsync(DbContextEventData e, InterceptionResult<int> result, CancellationToken ct = default) =>
            ValueTask.FromResult(SavingChanges(e, result));
    }

    private long _seq;

    /// <summary>Seq sinh lúc lưu (<see cref="Identity"/>) (tăng dần chung với tin hệ thống, như cột identity trên Postgres).</summary>
    private Message Msg(ChatDbContext db, Conversation c, Guid sender, string text, params (string Name, bool Image)[] files)
    {
        var m = new Message
        {
            ConversationId = c.Id, SenderId = sender, SenderName = sender.ToString()[^1..], Text = text,
            CreatedAt = T0.AddMinutes(++_seq),
        };
        foreach (var (name, image) in files)
            m.Attachments.Add(new MessageAttachment
            {
                MessageId = m.Id, FileKey = $"chat/{name}", FileName = name, ContentType = image ? "image/png" : "application/pdf", Size = 10, IsImage = image,
            });
        db.Messages.Add(m);
        db.SaveChanges();
        if (m.Seq > c.LastSeq) c.LastSeq = m.Seq;
        db.SaveChanges();
        return m;
    }

    private static Conversation Direct(ChatDbContext db)
    {
        var c = new Conversation { Type = ConversationType.Direct, UserLowId = Alice, UserHighId = Bob, CreatedAt = T0 };
        db.Conversations.Add(c);
        db.SaveChanges();
        return c;
    }

    private static Conversation Group(ChatDbContext db, params Guid[] members)
    {
        var c = new Conversation { Type = ConversationType.Group, Title = "Nhóm", CreatedBy = members[0], OwnerId = members[0], CreatedAt = T0 };
        db.Conversations.Add(c);
        foreach (var u in members) db.RoomMembers.Add(new RoomMember { ConversationId = c.Id, UserId = u, JoinedAt = T0 });
        db.SaveChanges();
        return c;
    }

    private static Task<Features.LibraryPageDto?> Library(ChatDbContext db, Conversation c, Guid me, LibraryKind kind) =>
        ChatLibrary.PageAsync(db, c, me, kind, null, null, a => Task.FromResult($"https://s3.test/{a.FileKey}"), default);

    private static ChatStore Store(ChatDbContext db)
    {
        var map = Path.Combine(Path.GetTempPath(), $"office-map-{Guid.NewGuid():N}.json");
        File.WriteAllText(map, """{"rooms":[]}""");
        var config = new ConfigurationBuilder().AddInMemoryCollection(new Dictionary<string, string?> { ["Realtime:MapPath"] = map }).Build();
        return new ChatStore(db, new ChatRooms(config, new Env()), new NoFiles(), new NoDirectory(), new Clock());
    }

    private sealed class Env : IHostEnvironment
    {
        public string EnvironmentName { get; set; } = "Test";
        public string ApplicationName { get; set; } = "Test";
        public string ContentRootPath { get; set; } = Path.GetTempPath();
        public IFileProvider ContentRootFileProvider { get; set; } = new NullFileProvider();
    }

    private sealed class NoFiles : IFileStorage
    {
        public Task UploadAsync(string key, Stream content, string contentType, CancellationToken ct = default) => throw new NotSupportedException();
        public Task<string> GetDownloadUrlAsync(string key, TimeSpan? ttl = null) => Task.FromResult($"https://s3.test/{key}");
        public Task<string> GetDownloadUrlAsync(string key, string fileName, bool inline, TimeSpan? ttl = null) => Task.FromResult($"https://s3.test/{key}");
        public Task DeleteAsync(string key, CancellationToken ct = default) => throw new NotSupportedException();
        public Task<MemoryStream> OpenReadAsync(string key, CancellationToken ct = default) => throw new NotSupportedException();
        public Task<string> GetUploadUrlAsync(string key, string contentType, TimeSpan ttl) => throw new NotSupportedException();
        public Task<long?> GetSizeAsync(string key, CancellationToken ct = default) => throw new NotSupportedException();
        public Task<UploadCheck> PromoteUploadAsync(string key, string fileName, CancellationToken ct = default) => throw new NotSupportedException();
        public Task<long?> CopyAsync(string sourceKey, string destinationKey, string fileName, CancellationToken ct = default) => throw new NotSupportedException();
    }

    private sealed class NoDirectory : IEmployeeDirectory
    {
        public Task<IReadOnlyList<EmployeeRef>> ListActiveAsync(CancellationToken ct = default) => Task.FromResult<IReadOnlyList<EmployeeRef>>([]);
        public Task<EmployeeRef?> GetByUserIdAsync(Guid userId, CancellationToken ct = default) => throw new NotSupportedException();
        public Task<EmployeeRef?> GetAsync(Guid employeeId, CancellationToken ct = default) => throw new NotSupportedException();
        public Task<IReadOnlyDictionary<Guid, EmployeeRef>> GetManyAsync(IReadOnlyCollection<Guid> employeeIds, CancellationToken ct = default) => throw new NotSupportedException();
        public Task<IReadOnlyList<EmployeeMatch>> SearchActiveAsync(string? term, int limit, CancellationToken ct = default) => throw new NotSupportedException();
        public Task<IReadOnlyCollection<Guid>> GetSubordinateIdsAsync(Guid managerEmployeeId, CancellationToken ct = default) => throw new NotSupportedException();
        public Task<IReadOnlyList<EmployeeRef>> ListEmployedAsync(DateOnly from, DateOnly to, CancellationToken ct = default) => throw new NotSupportedException();
        public Task<EmployeeProfile?> GetProfileAsync(Guid employeeId, CancellationToken ct = default) => throw new NotSupportedException();
        public Task<IReadOnlyDictionary<Guid, BankAccountInfo>> GetBankAccountsAsync(IReadOnlyCollection<Guid> employeeIds, CancellationToken ct = default) => throw new NotSupportedException();
        public Task<IReadOnlyList<DepartmentRef>> ListDepartmentsAsync(CancellationToken ct = default) => throw new NotSupportedException();
        public Task<PositionRef?> GetPositionAsync(Guid employeeId, CancellationToken ct = default) => throw new NotSupportedException();
    }
}
