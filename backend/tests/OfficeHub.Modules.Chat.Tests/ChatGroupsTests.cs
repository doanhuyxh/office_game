using Microsoft.EntityFrameworkCore;
using OfficeHub.BuildingBlocks.Storage;
using OfficeHub.Modules.Chat.Domain;
using OfficeHub.Modules.Chat.Infrastructure;
using SkiaSharp;

namespace OfficeHub.Modules.Chat.Tests;

/// <summary>
/// TEST-286: đổi ảnh / tên nhóm (mọi thành viên), chủ nhóm và chuyển quyền khi rời. DB = EF InMemory (transaction + <c>FOR UPDATE</c>
/// chỉ chạy trên Postgres — e2e DB tạm kiểm hai người rời đồng thời); S3 = bộ nhớ.
/// </summary>
public class ChatGroupsTests
{
    private static readonly DateTimeOffset T0 = new(2026, 12, 10, 3, 0, 0, TimeSpan.Zero);
    private static readonly Guid Alice = Guid.Parse("00000000-0000-0000-0000-00000000000a"),
        Bob = Guid.Parse("00000000-0000-0000-0000-00000000000b"),
        Carol = Guid.Parse("00000000-0000-0000-0000-00000000000c"),
        Dave = Guid.Parse("00000000-0000-0000-0000-00000000000d");

    private sealed class MemoryFiles : IFileStorage
    {
        public readonly Dictionary<string, byte[]> Objects = [];
        public readonly List<string> Deleted = [];

        public Task UploadAsync(string key, Stream content, string contentType, CancellationToken ct = default)
        {
            using var ms = new MemoryStream();
            content.CopyTo(ms);
            Objects[key] = ms.ToArray();
            return Task.CompletedTask;
        }

        public Task<string> GetDownloadUrlAsync(string key, TimeSpan? ttl = null) => Task.FromResult($"https://s3.test/{key}");
        public Task<string> GetDownloadUrlAsync(string key, string fileName, bool inline, TimeSpan? ttl = null) => Task.FromResult($"https://s3.test/{key}");

        public Task DeleteAsync(string key, CancellationToken ct = default)
        {
            Objects.Remove(key);
            Deleted.Add(key);
            return Task.CompletedTask;
        }

        public Task<MemoryStream> OpenReadAsync(string key, CancellationToken ct = default) => Task.FromResult(new MemoryStream(Objects[key]));
        public Task<string> GetUploadUrlAsync(string key, string contentType, TimeSpan ttl) => Task.FromResult($"https://s3.test/put/{key}");
        public Task<long?> GetSizeAsync(string key, CancellationToken ct = default) => Task.FromResult(Objects.TryGetValue(key, out var b) ? (long?)b.Length : null);

        public Task<UploadCheck> PromoteUploadAsync(string key, string fileName, CancellationToken ct = default) =>
            Task.FromResult(new UploadCheck(Objects.TryGetValue(key, out var b) ? b.Length : null));

        public Task<long?> CopyAsync(string sourceKey, string destinationKey, string fileName, CancellationToken ct = default) => throw new NotSupportedException();
    }

    /// <summary>Mỗi lần hỏi giờ tiến 1 giây — tin hệ thống của các lần thao tác nối tiếp có thứ tự rõ.</summary>
    private sealed class Clock : TimeProvider
    {
        private int _ticks;
        public override DateTimeOffset GetUtcNow() => T0.AddHours(1).AddSeconds(Interlocked.Increment(ref _ticks));
    }

    private static ChatDbContext NewDb() =>
        new(new DbContextOptionsBuilder<ChatDbContext>().UseInMemoryDatabase($"chat-groups-{Guid.NewGuid()}").Options);

    /// <summary>Nhóm: Alice tạo + là chủ; thành viên vào theo thứ tự tham số (mỗi người sau 1 phút).</summary>
    private static Conversation Group(ChatDbContext db, Guid? owner, params Guid[] members)
    {
        var c = new Conversation { Type = ConversationType.Group, Title = "Dự án A", CreatedBy = Alice, OwnerId = owner, CreatedAt = T0 };
        db.Conversations.Add(c);
        for (var i = 0; i < members.Length; i++)
            db.RoomMembers.Add(new RoomMember { ConversationId = c.Id, UserId = members[i], JoinedAt = T0.AddMinutes(i) });
        db.SaveChanges();
        return c;
    }

    private static byte[] Png(int w, int h)
    {
        using var bmp = new SKBitmap(new SKImageInfo(w, h, SKColorType.Rgba8888, SKAlphaType.Premul));
        bmp.Erase(SKColors.SteelBlue);
        using var data = bmp.Encode(SKEncodedImageFormat.Png, 90);
        return data.ToArray();
    }

    private static UploadTicket Ticket(ChatDbContext db, MemoryFiles files, Conversation c, Guid user, string name, string type, byte[] content)
    {
        var t = new UploadTicket
        {
            ConversationId = c.Id, UserId = user, FileName = name, ContentType = type, Size = content.Length, CreatedAt = T0, FileKey = $"chat/2026/12/x/{name}",
        };
        files.Objects[t.FileKey] = content;
        db.UploadTickets.Add(t);
        db.SaveChanges();
        return t;
    }

    private static Task<string> Name(Guid u, CancellationToken _) =>
        Task.FromResult(u == Alice ? "Alice" : u == Bob ? "Bob" : u == Carol ? "Carol" : "Dave");

    private static List<string?> SystemTexts(ChatDbContext db, Conversation c) =>
        db.Messages.Where(m => m.ConversationId == c.Id && m.SenderId == Guid.Empty).OrderBy(m => m.CreatedAt).Select(m => m.Text).ToList();

    // ---------------- Đổi tên / ảnh ----------------

    [Fact]
    public async Task Any_member_renames_group_with_system_message_and_same_title_is_a_noop()
    {
        using var db = NewDb();
        var files = new MemoryFiles();
        var c = Group(db, Alice, Alice, Bob);
        var groups = new ChatGroups(db, files, new Clock());

        var (ok, err) = await groups.UpdateAsync(c, Bob, "Bob", "  Dự án B  ", null, false, default);
        Assert.Null(err);
        Assert.Equal("Dự án B", ok!.Conversation.Title);
        var msg = Assert.Single(ok.SystemMessages);
        Assert.Equal("Bob đã đổi tên nhóm thành \"Dự án B\"", msg.Text);
        Assert.Equal(ChatRules.SystemSenderName, msg.SenderName);
        Assert.Equal(msg.Text, c.LastPreview);

        (ok, err) = await groups.UpdateAsync(c, Alice, "Alice", "Dự án B", null, false, default);
        Assert.Null(err);
        Assert.Empty(ok!.SystemMessages);
        Assert.Single(SystemTexts(db, c));
    }

    [Theory]
    [InlineData("   ", "Nhập tên nhóm")]
    [InlineData(null, null)]
    public async Task Blank_title_is_rejected_null_title_keeps_name(string? title, string? error)
    {
        using var db = NewDb();
        var c = Group(db, Alice, Alice, Bob);
        var (ok, err) = await new ChatGroups(db, new MemoryFiles(), new Clock()).UpdateAsync(c, Alice, "Alice", title, null, false, default);
        if (error is null)
        {
            Assert.Null(err);
            Assert.Equal("Dự án A", ok!.Conversation.Title);
        }
        else
        {
            Assert.Equal((400, error, "title"), (err!.Status, err.Message, err.Field));
            Assert.Equal("Dự án A", c.Title);
        }
    }

    [Fact]
    public async Task Title_over_100_chars_is_rejected()
    {
        using var db = NewDb();
        var c = Group(db, Alice, Alice);
        var (_, err) = await new ChatGroups(db, new MemoryFiles(), new Clock()).UpdateAsync(c, Alice, "Alice", new string('a', 101), null, false, default);
        Assert.Equal(400, err!.Status);
        Assert.Equal("title", err.Field);
    }

    [Fact]
    public async Task Non_group_conversation_is_rejected()
    {
        using var db = NewDb();
        var c = new Conversation { Type = ConversationType.Direct, UserLowId = Alice, UserHighId = Bob, CreatedAt = T0 };
        db.Conversations.Add(c);
        db.SaveChanges();
        var (_, err) = await new ChatGroups(db, new MemoryFiles(), new Clock()).UpdateAsync(c, Alice, "Alice", "X", null, false, default);
        Assert.Equal(400, err!.Status);
    }

    [Fact]
    public async Task Outsider_cannot_access_group()
    {
        using var db = NewDb();
        var c = Group(db, Alice, Alice, Bob);
        Assert.False(await ChatStore.CanAccessAsync(db, c, Carol, default)); // endpoint trả 404
        Assert.True(await ChatStore.CanAccessAsync(db, c, Bob, default));
    }

    [Fact]
    public async Task Avatar_upload_is_cropped_to_256_square_jpeg_and_replaces_old_file()
    {
        using var db = NewDb();
        var files = new MemoryFiles();
        var c = Group(db, Alice, Alice, Bob);
        var groups = new ChatGroups(db, files, new Clock());

        var t1 = Ticket(db, files, c, Bob, "anh.png", "image/png", Png(800, 400));
        var (ok, err) = await groups.UpdateAsync(c, Bob, "Bob", null, t1.Id, false, default);
        Assert.Null(err);
        var key1 = ok!.Conversation.AvatarFileKey!;
        Assert.StartsWith($"chat/avatars/{c.Id:N}/", key1);
        Assert.EndsWith(".jpg", key1);
        using (var img = SKBitmap.Decode(files.Objects[key1]))
            Assert.Equal((256, 256), (img.Width, img.Height));
        Assert.Contains(t1.FileKey, files.Deleted); // file gốc của vé bị xoá
        Assert.False(db.UploadTickets.Any());
        Assert.Equal(["Bob đã đổi ảnh nhóm"], ok.SystemMessages.Select(m => m.Text));
        Assert.NotNull(c.AvatarUpdatedAt);

        var t2 = Ticket(db, files, c, Alice, "moi.webp", "image/webp", Png(300, 300));
        (ok, err) = await groups.UpdateAsync(c, Alice, "Alice", "Tên mới", t2.Id, false, default);
        Assert.Null(err);
        Assert.NotEqual(key1, c.AvatarFileKey);
        Assert.Contains(key1, files.Deleted); // ảnh cũ bị xoá
        Assert.Equal(["Alice đã đổi ảnh nhóm", "Alice đã đổi tên nhóm thành \"Tên mới\""], ok!.SystemMessages.Select(m => m.Text));
    }

    [Fact]
    public async Task Remove_avatar_clears_key_and_deletes_file_and_is_noop_without_avatar()
    {
        using var db = NewDb();
        var files = new MemoryFiles();
        var c = Group(db, Alice, Alice, Bob);
        c.AvatarFileKey = "chat/avatars/old.jpg";
        files.Objects[c.AvatarFileKey] = [1];
        db.SaveChanges();
        var groups = new ChatGroups(db, files, new Clock());

        var (ok, _) = await groups.UpdateAsync(c, Bob, "Bob", null, null, true, default);
        Assert.Null(c.AvatarFileKey);
        Assert.Contains("chat/avatars/old.jpg", files.Deleted);
        Assert.Equal(["Bob đã gỡ ảnh nhóm"], ok!.SystemMessages.Select(m => m.Text));

        (ok, _) = await groups.UpdateAsync(c, Bob, "Bob", null, null, true, default);
        Assert.Empty(ok!.SystemMessages);
    }

    [Theory]
    [InlineData("tai-lieu.pdf", "application/pdf")]
    [InlineData("dong.gif", "image/gif")]
    public async Task Avatar_of_wrong_type_is_400(string name, string type)
    {
        using var db = NewDb();
        var files = new MemoryFiles();
        var c = Group(db, Alice, Alice);
        var t = Ticket(db, files, c, Alice, name, type, [1, 2, 3]);
        var (_, err) = await new ChatGroups(db, files, new Clock()).UpdateAsync(c, Alice, "Alice", null, t.Id, false, default);
        Assert.Equal((400, "avatarUploadId"), (err!.Status, err.Field));
        Assert.Null(c.AvatarFileKey);
    }

    [Fact]
    public async Task Corrupt_image_is_422_and_nothing_changes()
    {
        using var db = NewDb();
        var files = new MemoryFiles();
        var c = Group(db, Alice, Alice);
        var t = Ticket(db, files, c, Alice, "hong.png", "image/png", [0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A, 1, 2, 3, 4]);
        var (_, err) = await new ChatGroups(db, files, new Clock()).UpdateAsync(c, Alice, "Alice", "Đổi tên", t.Id, false, default);
        Assert.Equal(422, err!.Status);
        Assert.Null(c.AvatarFileKey);
        Assert.Empty(SystemTexts(db, c));
    }

    [Fact]
    public async Task Ticket_of_another_user_or_both_upload_and_remove_is_400()
    {
        using var db = NewDb();
        var files = new MemoryFiles();
        var c = Group(db, Alice, Alice, Bob);
        var t = Ticket(db, files, c, Alice, "anh.png", "image/png", Png(64, 64));
        var groups = new ChatGroups(db, files, new Clock());

        var (_, err) = await groups.UpdateAsync(c, Bob, "Bob", null, t.Id, false, default);
        Assert.Equal((400, "avatarUploadId"), (err!.Status, err.Field));
        (_, err) = await groups.UpdateAsync(c, Alice, "Alice", null, t.Id, true, default);
        Assert.Equal((400, "avatarUploadId"), (err!.Status, err.Field));
    }

    // ---------------- Chủ nhóm + rời nhóm ----------------

    [Fact]
    public async Task Regular_member_leaves_without_owner_change_or_message()
    {
        using var db = NewDb();
        var c = Group(db, Alice, Alice, Bob, Carol);
        var (ok, err) = await new ChatGroups(db, new MemoryFiles(), new Clock()).LeaveAsync(c, Bob, "Bob", null, Name, default);
        Assert.Null(err);
        Assert.Equal(Alice, ok!.Conversation.OwnerId);
        Assert.Empty(ok.SystemMessages);
        Assert.DoesNotContain(db.RoomMembers, m => m.UserId == Bob);
    }

    [Fact]
    public async Task Owner_leaves_and_hands_over_to_chosen_member()
    {
        using var db = NewDb();
        var c = Group(db, Alice, Alice, Bob, Carol);
        var (ok, _) = await new ChatGroups(db, new MemoryFiles(), new Clock()).LeaveAsync(c, Alice, "Alice", Carol, Name, default);
        Assert.Equal(Carol, ok!.Conversation.OwnerId);
        Assert.Equal(["Alice đã rời nhóm · Carol là chủ nhóm mới"], ok.SystemMessages.Select(m => m.Text));
        Assert.Equal(2, db.RoomMembers.Count());
    }

    [Fact]
    public async Task Owner_leaving_without_choice_hands_over_to_earliest_member()
    {
        using var db = NewDb();
        var c = Group(db, Alice, Alice, Carol, Bob); // Carol vào trước Bob
        var (ok, _) = await new ChatGroups(db, new MemoryFiles(), new Clock()).LeaveAsync(c, Alice, "Alice", null, Name, default);
        Assert.Equal(Carol, ok!.Conversation.OwnerId);
    }

    [Fact]
    public async Task New_owner_outside_group_is_400_and_owner_stays()
    {
        using var db = NewDb();
        var c = Group(db, Alice, Alice, Bob);
        var (_, err) = await new ChatGroups(db, new MemoryFiles(), new Clock()).LeaveAsync(c, Alice, "Alice", Dave, Name, default);
        Assert.Equal((400, "newOwnerId"), (err!.Status, err.Field));
        Assert.Equal(Alice, c.OwnerId);
        Assert.Contains(db.RoomMembers, m => m.UserId == Alice);
        // tự chọn chính mình (đang rời) cũng không hợp lệ
        (_, err) = await new ChatGroups(db, new MemoryFiles(), new Clock()).LeaveAsync(c, Alice, "Alice", Alice, Name, default);
        Assert.Equal(400, err!.Status);
    }

    [Fact]
    public async Task Last_member_owner_leaves_and_group_has_no_owner()
    {
        using var db = NewDb();
        var c = Group(db, Alice, Alice);
        var (ok, _) = await new ChatGroups(db, new MemoryFiles(), new Clock()).LeaveAsync(c, Alice, "Alice", null, Name, default);
        Assert.Null(ok!.Conversation.OwnerId);
        Assert.Empty(ok.SystemMessages);
        Assert.False(db.RoomMembers.Any());
    }

    [Fact]
    public async Task Successive_owner_leaves_always_keep_an_owner_and_repeat_leave_is_not_found()
    {
        using var db = NewDb();
        var c = Group(db, Alice, Alice, Bob, Carol);
        var groups = new ChatGroups(db, new MemoryFiles(), new Clock());
        await groups.LeaveAsync(c, Alice, "Alice", null, Name, default);
        Assert.Equal(Bob, c.OwnerId);
        await groups.LeaveAsync(c, Bob, "Bob", null, Name, default);
        Assert.Equal(Carol, c.OwnerId);
        var (ok, err) = await groups.LeaveAsync(c, Bob, "Bob", null, Name, default);
        Assert.Null(ok); // đã rời → endpoint 404
        Assert.Null(err);
        Assert.Equal(["Alice đã rời nhóm · Bob là chủ nhóm mới", "Bob đã rời nhóm · Carol là chủ nhóm mới"], SystemTexts(db, c));
    }

    [Fact]
    public void Initial_owner_rule_matches_migration_backfill()
    {
        (Guid, DateTimeOffset)[] members = [(Carol, T0.AddMinutes(2)), (Bob, T0.AddMinutes(1)), (Alice, T0)];
        Assert.Equal(Alice, ChatGroupRules.InitialOwner(Alice, members)); // người tạo còn trong nhóm
        Assert.Equal(Bob, ChatGroupRules.InitialOwner(Dave, members[..2])); // người tạo đã rời → vào sớm nhất
        Assert.Equal(Bob, ChatGroupRules.InitialOwner(null, [(Carol, T0), (Bob, T0)])); // cùng lúc → UserId nhỏ hơn
        Assert.Null(ChatGroupRules.InitialOwner(Alice, []));
    }
}
