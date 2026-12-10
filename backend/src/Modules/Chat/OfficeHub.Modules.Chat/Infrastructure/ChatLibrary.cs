using Microsoft.EntityFrameworkCore;
using OfficeHub.Modules.Chat.Domain;
using OfficeHub.Modules.Chat.Features;

namespace OfficeHub.Modules.Chat.Infrastructure;

/// <summary>
/// Kho Ảnh / Tệp / Link của một hội thoại (ngăn cài đặt hội thoại — TEST-285). Phân trang theo TIN (con trỏ <c>Seq</c>, mới nhất trước):
/// mỗi trang tối đa <see cref="ChatRules.LibraryMaxTake"/> tin có nội dung đúng loại, trả mọi tệp / link của các tin đó (không cắt đôi một tin
/// giữa hai trang). Bỏ tin đã thu hồi và tin trước mốc xoá lịch sử (TEST-287). Không thêm cột: link tách từ chữ lúc đọc bằng <see cref="ChatRules.ExtractLinks"/>.
/// </summary>
public static class ChatLibrary
{
    /// <summary>Null = người dùng không xem được hội thoại (endpoint trả 404 như đọc tin).</summary>
    /// <param name="urlOf">Link presigned của tệp (endpoint: <c>IFileStorage</c>; test: giả).</param>
    public static async Task<LibraryPageDto?> PageAsync(ChatDbContext db, Conversation conv, Guid me, LibraryKind kind, long? before, int? take,
        Func<MessageAttachment, Task<string>> urlOf, CancellationToken ct)
    {
        if (!await ChatStore.CanAccessAsync(db, conv, me, ct)) return null;
        var n = ChatRules.LibraryTake(take);

        var q = ChatStore.AfterClear(db, db.Messages.AsNoTracking()).Where(m => m.ConversationId == conv.Id && m.DeletedAt == null);
        if (before is > 0) q = q.Where(m => m.Seq < before);
        if (kind == LibraryKind.Links)
        {
            // Lọc thô ở DB (lower(text) LIKE), tách URL thật ở server — tin chỉ có chữ "http" không ra link nào thì bỏ qua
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
