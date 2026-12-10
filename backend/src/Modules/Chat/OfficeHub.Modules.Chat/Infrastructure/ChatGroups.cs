using Microsoft.EntityFrameworkCore;
using OfficeHub.BuildingBlocks.Imaging;
using OfficeHub.BuildingBlocks.Storage;
using OfficeHub.Modules.Chat.Domain;

namespace OfficeHub.Modules.Chat.Infrastructure;

/// <summary>Lỗi khi đổi nhóm / rời nhóm: 400 (có <see cref="Field"/>), 409, 422 — endpoint đổi sang ProblemDetails.</summary>
public sealed record GroupError(int Status, string Message, string? Field = null);

/// <summary>Kết quả đổi nhóm / rời nhóm: hội thoại sau khi đổi + tin hệ thống vừa ghi (theo thứ tự) để phát realtime.</summary>
public sealed record GroupChange(Conversation Conversation, IReadOnlyList<Message> SystemMessages);

/// <summary>
/// Đổi ảnh / tên nhóm và rời nhóm có chuyển quyền chủ nhóm (TEST-286). Người gọi đã được kiểm tra là thành viên nhóm (endpoint trả 404 nếu không).
/// Tách khỏi endpoint để test bằng EF InMemory (transaction + khoá dòng chỉ chạy trên Postgres).
/// </summary>
public sealed class ChatGroups(ChatDbContext db, IFileStorage files, TimeProvider clock)
{
    /// <summary>
    /// Đổi tên (<paramref name="title"/> khác null) và / hoặc ảnh (<paramref name="avatarUploadId"/> = vé <c>POST /uploads</c> của chính tôi cho nhóm này,
    /// hoặc <paramref name="removeAvatar"/>). Mỗi thay đổi thật ghi một tin hệ thống; không đổi gì → không ghi.
    /// </summary>
    public async Task<(GroupChange? Ok, GroupError? Error)> UpdateAsync(Conversation conv, Guid me, string actorName, string? title,
        Guid? avatarUploadId, bool removeAvatar, CancellationToken ct)
    {
        if (conv.Type != ConversationType.Group) return (null, new GroupError(400, "Chỉ nhóm chat mới đổi được ảnh / tên", "id"));
        string? newTitle = null;
        if (title is not null)
        {
            if (ChatGroupRules.TitleError(title) is { } bad) return (null, new GroupError(400, bad, "title"));
            newTitle = title.Trim();
        }
        var uploadId = avatarUploadId is { } u && u != Guid.Empty ? u : (Guid?)null;
        if (uploadId is not null && removeAvatar) return (null, new GroupError(400, "Chọn ảnh mới hoặc gỡ ảnh, không làm cả hai", "avatarUploadId"));

        var now = clock.GetUtcNow();
        string? newKey = null;
        UploadTicket? ticket = null;
        if (uploadId is { } tid)
        {
            ticket = await db.UploadTickets.FirstOrDefaultAsync(t => t.Id == tid && t.UserId == me && t.ConversationId == conv.Id, ct);
            if (ticket is null) return (null, new GroupError(400, "Ảnh tải lên không hợp lệ hoặc đã hết hạn — chọn lại ảnh", "avatarUploadId"));
            if (!ChatGroupRules.IsAvatarType(ticket.ContentType))
                return (null, new GroupError(400, "Ảnh nhóm chỉ nhận JPEG, PNG hoặc WebP", "avatarUploadId"));
            var check = await files.PromoteUploadAsync(ticket.FileKey, ticket.FileName, ct);
            if (check.Error is { } badFile) return (null, new GroupError(400, badFile, "avatarUploadId"));
            if (check.Size is not { } size) return (null, new GroupError(409, "Ảnh chưa tải lên xong — thử lại"));
            if (size <= 0 || size > ChatRules.MaxImageSize) return (null, new GroupError(400, "Ảnh tối đa 10 MB", "avatarUploadId"));
            ImageThumbnail.Result? square;
            await using (var src = await files.OpenReadAsync(ticket.FileKey, ct))
                square = ImageThumbnail.ToSquareJpeg(src, ChatGroupRules.GroupAvatarSide);
            if (square is null) return (null, new GroupError(422, "Không đọc được ảnh (hỏng hoặc quá lớn)"));
            newKey = ChatGroupRules.AvatarKey(conv.Id, Guid.CreateVersion7());
            using var ms = new MemoryStream(square.Data);
            await files.UploadAsync(newKey, ms, square.ContentType, ct);
        }

        var texts = new List<string>();
        var oldKey = conv.AvatarFileKey;
        if (newKey is not null)
        {
            conv.AvatarFileKey = newKey;
            conv.AvatarUpdatedAt = now;
            texts.Add(ChatGroupRules.AvatarChangedText(actorName));
        }
        else if (removeAvatar && oldKey is not null)
        {
            conv.AvatarFileKey = null;
            conv.AvatarUpdatedAt = now;
            texts.Add(ChatGroupRules.AvatarRemovedText(actorName));
        }
        if (newTitle is not null && newTitle != conv.Title)
        {
            conv.Title = newTitle;
            texts.Add(ChatGroupRules.TitleChangedText(actorName, newTitle));
        }
        if (ticket is not null) db.UploadTickets.Remove(ticket);
        var msgs = texts.Select(t => SystemMessage(conv.Id, t, now)).ToList();
        db.Messages.AddRange(msgs);
        await db.SaveChangesAsync(ct);
        await BumpLastAsync(db, conv, msgs, now, ct);

        // Sau khi đã lưu: dọn file gốc của vé và ảnh cũ (lỗi S3 ở đây không làm hỏng thay đổi đã ghi)
        if (ticket is not null) await TryDeleteAsync(ticket.FileKey, ct);
        if (oldKey is not null && oldKey != conv.AvatarFileKey) await TryDeleteAsync(oldKey, ct);
        return (new GroupChange(conv, msgs), null);
    }

    /// <summary>
    /// Rời nhóm. Không phải chủ → chỉ rời. Chủ rời, nhóm còn người → chuyển chủ cho <paramref name="newOwnerId"/> (phải là thành viên còn lại)
    /// hoặc người vào sớm nhất, ghi tin hệ thống. Chủ là người cuối → <c>OwnerId = null</c>. Đổi chủ + xoá thành viên trong một transaction,
    /// khoá dòng hội thoại (<c>FOR UPDATE</c>) — hai người rời đồng thời không làm nhóm mất chủ. Đã không còn là thành viên → null (404).
    /// </summary>
    public async Task<(GroupChange? Ok, GroupError? Error)> LeaveAsync(Conversation conv, Guid me, string actorName, Guid? newOwnerId,
        Func<Guid, CancellationToken, Task<string>> nameOf, CancellationToken ct)
    {
        var relational = db.Database.IsRelational();
        await using var tx = relational ? await db.Database.BeginTransactionAsync(ct) : null;
        if (relational)
        {
            await db.Database.ExecuteSqlInterpolatedAsync(
                $"SELECT 1 FROM chat.conversations WHERE \"Id\" = {conv.Id} FOR UPDATE", ct);
            await db.Entry(conv).ReloadAsync(ct); // chủ có thể vừa đổi bởi người rời trước
        }
        var members = await db.RoomMembers.Where(m => m.ConversationId == conv.Id).ToListAsync(ct);
        var mine = members.FirstOrDefault(m => m.UserId == me);
        if (mine is null) return (null, null);

        var now = clock.GetUtcNow();
        var msgs = new List<Message>();
        if (conv.Type == ConversationType.Group && conv.OwnerId == me)
        {
            var remaining = members.Where(m => m.UserId != me).Select(m => (m.UserId, m.JoinedAt)).ToList();
            var (owner, error) = ChatGroupRules.NextOwner(remaining, newOwnerId);
            if (error is not null) return (null, new GroupError(400, error, "newOwnerId"));
            conv.OwnerId = owner;
            if (owner is { } o) msgs.Add(SystemMessage(conv.Id, ChatGroupRules.OwnerLeftText(actorName, await nameOf(o, ct)), now));
        }
        db.RoomMembers.Remove(mine);
        db.ReadStates.RemoveRange(await db.ReadStates.Where(r => r.ConversationId == conv.Id && r.UserId == me).ToListAsync(ct));
        db.Messages.AddRange(msgs);
        await db.SaveChangesAsync(ct);
        await BumpLastAsync(db, conv, msgs, now, ct);
        if (tx is not null) await tx.CommitAsync(ct);
        return (new GroupChange(conv, msgs), null);
    }

    internal static Message SystemMessage(Guid conversationId, string text, DateTimeOffset now) => new()
    {
        ConversationId = conversationId, SenderId = Guid.Empty, SenderName = ChatRules.SystemSenderName,
        Text = text.Length > ChatRules.MaxTextLength ? text[..ChatRules.MaxTextLength] : text, CreatedAt = now,
    };

    /// <summary>Tin hệ thống mới nhất thành dòng xem trước của hội thoại (Postgres: chỉ tiến <c>LastSeq</c> như khi gửi tin).</summary>
    internal static async Task BumpLastAsync(ChatDbContext db, Conversation conv, IReadOnlyList<Message> msgs, DateTimeOffset now, CancellationToken ct)
    {
        if (msgs.Count == 0) return;
        var last = msgs[^1];
        var preview = ChatRules.Preview(last.Text, []);
        if (db.Database.IsRelational())
        {
            await db.Conversations.Where(c => c.Id == conv.Id && c.LastSeq < last.Seq).ExecuteUpdateAsync(s => s
                .SetProperty(c => c.LastSeq, last.Seq).SetProperty(c => c.LastMessageAt, now).SetProperty(c => c.LastPreview, preview), ct);
            if (conv.LastSeq < last.Seq) (conv.LastSeq, conv.LastMessageAt, conv.LastPreview) = (last.Seq, now, preview);
        }
        else
        {
            (conv.LastSeq, conv.LastMessageAt, conv.LastPreview) = (Math.Max(conv.LastSeq, last.Seq), now, preview);
            await db.SaveChangesAsync(ct);
        }
    }

    private async Task TryDeleteAsync(string key, CancellationToken ct)
    {
        try { await files.DeleteAsync(key, ct); }
        catch (Exception) when (!ct.IsCancellationRequested) { /* file mồ côi trên S3 — không ảnh hưởng dữ liệu */ }
    }
}
