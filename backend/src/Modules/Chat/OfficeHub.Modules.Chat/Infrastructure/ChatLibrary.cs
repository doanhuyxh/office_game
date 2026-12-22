using Microsoft.EntityFrameworkCore;
using OfficeHub.Modules.Chat.Domain;
using OfficeHub.Modules.Chat.Features;

namespace OfficeHub.Modules.Chat.Infrastructure;

public static class ChatLibrary
{
    public static async Task<LibraryPageDto?> PageAsync(ChatDbContext db, Conversation conv, Guid me, LibraryKind kind, long? before, int? take,
        Func<MessageAttachment, Task<string>> urlOf, CancellationToken ct)
    {
        if (!await ChatStore.CanAccessAsync(db, conv, me, ct)) return null;
        var n = ChatRules.LibraryTake(take);

        var q = ChatStore.AfterClear(db, db.Messages.AsNoTracking()).Where(m => m.ConversationId == conv.Id && m.DeletedAt == null);
        if (before is > 0) q = q.Where(m => m.Seq < before);
        if (kind == LibraryKind.Links)
        {
            q = q.Where(m => m.Text != null && (m.Text.ToLower().Contains("http://") || m.Text.ToLower().Contains("https://")));
        }
        else
        {
            var image = kind == LibraryKind.Media;
            q = q.Where(m => db.Attachments.Any(a => a.MessageId == m.Id && a.IsImage == image));
        }
        var rows = await q.OrderByDescending(m => m.Seq).Take(n + 1)
            .Select(m => new { m.Id, m.Seq, m.SenderId, m.SenderName, m.CreatedAt, m.Text })
            .ToListAsync(ct);
        var hasMore = rows.Count > n;
        var page = rows.Take(n).ToList();
        var items = new List<LibraryItemDto>();

        if (kind == LibraryKind.Links)
        {
            foreach (var m in page)
                foreach (var (url, host) in ChatRules.ExtractLinks(m.Text))
                    items.Add(new LibraryItemDto(m.Id, m.Seq, m.SenderId, m.SenderName, m.CreatedAt, Url: url, Host: host));
        }
        else if (page.Count > 0)
        {
            var image = kind == LibraryKind.Media;
            var ids = page.Select(m => m.Id).ToList();
            var atts = (await db.Attachments.AsNoTracking().Where(a => ids.Contains(a.MessageId) && a.IsImage == image).ToListAsync(ct))
                .OrderBy(a => a.Id).ToLookup(a => a.MessageId);
            foreach (var m in page)
                foreach (var a in atts[m.Id])
                    items.Add(new LibraryItemDto(m.Id, m.Seq, m.SenderId, m.SenderName, m.CreatedAt,
                        Attachment: new AttachmentDto(a.Id, a.FileName, a.ContentType, a.Size, a.IsImage, await urlOf(a))));
        }
        return new LibraryPageDto(items, hasMore, hasMore ? page[^1].Seq : null);
    }
}
