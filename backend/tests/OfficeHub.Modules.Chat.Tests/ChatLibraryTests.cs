using Microsoft.EntityFrameworkCore;
using OfficeHub.Modules.Chat.Domain;
using OfficeHub.Modules.Chat.Features;
using OfficeHub.Modules.Chat.Infrastructure;

namespace OfficeHub.Modules.Chat.Tests;

/// <summary>
/// TEST-285: kho Ảnh / Tệp / Link của hội thoại — 3 loại kind, phân trang con trỏ <c>before</c>, bỏ tin thu hồi, tách nhiều link / tin,
/// người ngoài nhóm / người thứ ba của 1-1 không xem được (endpoint trả 404). DB = EF InMemory (truy vấn LINQ thuần, không SQL riêng Postgres).
/// </summary>
public class ChatLibraryTests
{
    private static readonly DateTimeOffset T0 = new(2026, 12, 10, 3, 0, 0, TimeSpan.Zero);
    private static readonly Guid Alice = Guid.CreateVersion7(), Bob = Guid.CreateVersion7(), Carol = Guid.CreateVersion7();

    private static ChatDbContext NewDb() =>
        new(new DbContextOptionsBuilder<ChatDbContext>().UseInMemoryDatabase($"chat-library-{Guid.NewGuid()}").Options);

    private static Task<string> FakeUrl(MessageAttachment a) => Task.FromResult($"https://s3.test/{a.FileKey}");

    private static long _seq;

    private static Message Msg(ChatDbContext db, Conversation c, Guid sender, string? text, params (string Name, bool Image)[] files)
    {
        var m = new Message
        {
            ConversationId = c.Id, SenderId = sender, SenderName = sender == Alice ? "Alice" : "Bob", Text = text,
            Seq = Interlocked.Increment(ref _seq), CreatedAt = T0.AddMinutes(_seq),
        };
        foreach (var (name, image) in files)
            m.Attachments.Add(new MessageAttachment
            {
                MessageId = m.Id, FileKey = $"chat/{name}", FileName = name, ContentType = image ? "image/png" : "application/pdf", Size = 10, IsImage = image,
            });
        db.Messages.Add(m);
        return m;
    }

    private static Conversation Group(ChatDbContext db, params Guid[] members)
    {
        var c = new Conversation { Type = ConversationType.Group, Title = "Nhóm", CreatedAt = T0 };
        db.Conversations.Add(c);
        foreach (var u in members) db.RoomMembers.Add(new RoomMember { ConversationId = c.Id, UserId = u, JoinedAt = T0 });
        return c;
    }

    private static Task<LibraryPageDto?> Page(ChatDbContext db, Conversation c, Guid me, LibraryKind kind, long? before = null, int? take = null) =>
        ChatLibrary.PageAsync(db, c, me, kind, before, take, FakeUrl, CancellationToken.None);

    [Fact]
    public async Task Each_kind_returns_only_its_items_newest_first()
    {
        using var db = NewDb();
        var c = Group(db, Alice, Bob);
        var m1 = Msg(db, c, Alice, "ảnh đầu", ("a.png", true));
        var m2 = Msg(db, c, Bob, "báo cáo https://docs.example.com/r?id=1", ("bao-cao.pdf", false), ("b.png", true));
        var m3 = Msg(db, c, Alice, "chỉ chữ thôi");
        await db.SaveChangesAsync();

        var media = (await Page(db, c, Alice, LibraryKind.Media))!;
        Assert.Equal(["b.png", "a.png"], media.Items.Select(i => i.Attachment!.FileName));
        Assert.All(media.Items, i => Assert.True(i.Attachment!.IsImage));
        Assert.Equal(m2.Id, media.Items[0].MessageId);
        Assert.Equal("Bob", media.Items[0].SenderName);
        Assert.Equal("https://s3.test/chat/b.png", media.Items[0].Attachment!.Url);
        Assert.False(media.HasMore);
        Assert.Null(media.NextBefore);

        var files = (await Page(db, c, Alice, LibraryKind.Files))!;
        var f = Assert.Single(files.Items);
        Assert.Equal("bao-cao.pdf", f.Attachment!.FileName);
        Assert.False(f.Attachment.IsImage);

        var links = (await Page(db, c, Alice, LibraryKind.Links))!;
        var l = Assert.Single(links.Items);
        Assert.Equal("https://docs.example.com/r?id=1", l.Url);
        Assert.Equal("docs.example.com", l.Host);
        Assert.Null(l.Attachment);
        Assert.DoesNotContain(links.Items, i => i.MessageId == m1.Id || i.MessageId == m3.Id);
    }

    [Fact]
    public async Task Before_cursor_pages_by_message_without_splitting_one()
    {
        using var db = NewDb();
        var c = Group(db, Alice, Bob);
        var sent = Enumerable.Range(1, 5).Select(i => Msg(db, c, Alice, null, ($"{i}-1.png", true), ($"{i}-2.png", true))).ToList();
        await db.SaveChangesAsync();

        var p1 = (await Page(db, c, Alice, LibraryKind.Media, take: 2))!;
        Assert.True(p1.HasMore);
        Assert.Equal(4, p1.Items.Count); // 2 tin × 2 ảnh — không cắt đôi một tin
        Assert.Equal([sent[4].Id, sent[3].Id], p1.Items.Select(i => i.MessageId).Distinct());
        Assert.Equal(sent[3].Seq, p1.NextBefore);

        var p2 = (await Page(db, c, Alice, LibraryKind.Media, before: p1.NextBefore, take: 2))!;
        Assert.Equal([sent[2].Id, sent[1].Id], p2.Items.Select(i => i.MessageId).Distinct());
        var p3 = (await Page(db, c, Alice, LibraryKind.Media, before: p2.NextBefore, take: 2))!;
        Assert.Equal([sent[0].Id], p3.Items.Select(i => i.MessageId).Distinct());
        Assert.False(p3.HasMore);
        Assert.Null(p3.NextBefore);
    }

    [Fact]
    public async Task Take_is_capped_at_50_messages()
    {
        using var db = NewDb();
        var c = Group(db, Alice);
        for (var i = 0; i < 60; i++) Msg(db, c, Alice, $"https://x.example/{i}");
        await db.SaveChangesAsync();
        var page = (await Page(db, c, Alice, LibraryKind.Links, take: 500))!;
        Assert.Equal(ChatRules.LibraryMaxTake, page.Items.Count);
        Assert.True(page.HasMore);
    }

    [Fact]
    public async Task Recalled_messages_are_left_out()
    {
        using var db = NewDb();
        var c = Group(db, Alice, Bob);
        Msg(db, c, Alice, "https://keep.example", ("keep.png", true), ("keep.pdf", false));
        var gone = Msg(db, c, Alice, "https://gone.example", ("gone.png", true), ("gone.pdf", false));
        gone.DeletedAt = T0.AddHours(1);
        await db.SaveChangesAsync();

        foreach (var kind in Enum.GetValues<LibraryKind>())
        {
            var page = (await Page(db, c, Bob, kind))!;
            Assert.Single(page.Items);
            Assert.DoesNotContain(page.Items, i => i.MessageId == gone.Id);
        }
    }

    [Fact]
    public async Task Several_links_in_one_message_become_several_items()
    {
        using var db = NewDb();
        var c = Group(db, Alice);
        var m = Msg(db, c, Alice, "Xem https://a.example/x, http://b.example:8080/y.\nvà (https://c.example/z) lại https://a.example/x nữa");
        await db.SaveChangesAsync();
        var page = (await Page(db, c, Alice, LibraryKind.Links))!;
        Assert.Equal(["https://a.example/x", "http://b.example:8080/y", "https://c.example/z"], page.Items.Select(i => i.Url));
        Assert.Equal(["a.example", "b.example", "c.example"], page.Items.Select(i => i.Host));
        Assert.All(page.Items, i => Assert.Equal(m.Id, i.MessageId));
    }

    [Fact]
    public async Task Outsider_of_group_gets_null()
    {
        using var db = NewDb();
        var c = Group(db, Alice, Bob);
        Msg(db, c, Alice, null, ("a.png", true));
        await db.SaveChangesAsync();
        Assert.Null(await Page(db, c, Carol, LibraryKind.Media));
        Assert.NotNull(await Page(db, c, Bob, LibraryKind.Media));
    }

    [Fact]
    public async Task Third_person_of_direct_gets_null()
    {
        using var db = NewDb();
        var (low, high) = ChatRules.DirectPair(Alice, Bob);
        var c = new Conversation { Type = ConversationType.Direct, UserLowId = low, UserHighId = high, CreatedAt = T0 };
        db.Conversations.Add(c);
        Msg(db, c, Alice, "https://riêng.example/tu", ("rieng.pdf", false));
        await db.SaveChangesAsync();
        Assert.Null(await Page(db, c, Carol, LibraryKind.Files));
        Assert.Null(await Page(db, c, Carol, LibraryKind.Links));
        Assert.Single((await Page(db, c, Bob, LibraryKind.Files))!.Items);
        Assert.Single((await Page(db, c, Alice, LibraryKind.Links))!.Items);
    }

    [Theory]
    [InlineData("media", LibraryKind.Media)]
    [InlineData(" FILES ", LibraryKind.Files)]
    [InlineData("links", LibraryKind.Links)]
    [InlineData("photos", null)]
    [InlineData(null, null)]
    public void Kind_is_parsed(string? input, LibraryKind? expected) => Assert.Equal(expected, ChatRules.ParseLibraryKind(input));

    [Theory]
    [InlineData("không có link", new string[0])]
    [InlineData("ftp://x.example/a", new string[0])]
    [InlineData("http://", new string[0])]
    [InlineData("HTTPS://Up.Example/A!", new[] { "HTTPS://Up.Example/A" })]
    [InlineData("wiki https://en.wikipedia.org/wiki/Foo_(bar).", new[] { "https://en.wikipedia.org/wiki/Foo_(bar)" })]
    [InlineData("\"https://q.example/a\"", new[] { "https://q.example/a" })]
    public void Links_are_extracted(string text, string[] expected) =>
        Assert.Equal(expected, ChatRules.ExtractLinks(text).Select(x => x.Url));
}
