using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;
using OfficeHub.Modules.Chat.Domain;
using OfficeHub.Modules.Meetings.Contracts;

namespace OfficeHub.Modules.Chat.Infrastructure;

internal sealed class MeetingRoomChannel(ChatDbContext db, TimeProvider clock, ILogger<MeetingRoomChannel> log) : IMeetingRoomChannel
{
    public Task<Guid?> ConversationIdAsync(string roomId, CancellationToken ct = default) =>
        db.Conversations.AsNoTracking().Where(c => c.RoomId == roomId).Select(c => (Guid?)c.Id).FirstOrDefaultAsync(ct);

    public async Task EnsureMembersAsync(string roomId, IReadOnlyCollection<Guid> userIds, CancellationToken ct = default)
    {
        var conv = await db.Conversations.AsNoTracking().FirstOrDefaultAsync(c => c.RoomId == roomId, ct);
        if (conv is null || userIds.Count == 0) return;
        var have = await db.RoomMembers.Where(m => m.ConversationId == conv.Id && userIds.Contains(m.UserId)).Select(m => m.UserId).ToListAsync(ct);
        var now = clock.GetUtcNow();
        foreach (var u in userIds.Distinct().Except(have))
        {
            db.RoomMembers.Add(new RoomMember { ConversationId = conv.Id, UserId = u, JoinedAt = now });
            if (!await db.ReadStates.AnyAsync(r => r.ConversationId == conv.Id && r.UserId == u, ct))
                db.ReadStates.Add(new ReadState { ConversationId = conv.Id, UserId = u, LastReadSeq = conv.LastSeq, UpdatedAt = now });
        }
        try { await db.SaveChangesAsync(ct); }
        catch (DbUpdateException) { db.ChangeTracker.Clear(); }
    }

    public async Task PostSystemAsync(string roomId, string text, CancellationToken ct = default)
    {
        try
        {
            var conv = await db.Conversations.AsNoTracking().FirstOrDefaultAsync(c => c.RoomId == roomId, ct);
            if (conv is null) return;
            var now = clock.GetUtcNow();
            var body = text.Length > ChatRules.MaxTextLength ? text[..ChatRules.MaxTextLength] : text;
            var msg = new Message { ConversationId = conv.Id, SenderId = Guid.Empty, SenderName = ChatRules.SystemSenderName, Text = body, CreatedAt = now };
            db.Messages.Add(msg);
            await db.SaveChangesAsync(ct);
            var preview = ChatRules.Preview(body, []);
            await db.Conversations.Where(c => c.Id == conv.Id && c.LastSeq < msg.Seq).ExecuteUpdateAsync(s => s
                .SetProperty(c => c.LastSeq, msg.Seq).SetProperty(c => c.LastMessageAt, now).SetProperty(c => c.LastPreview, preview), ct);
        }
        catch (Exception ex) when (!ct.IsCancellationRequested)
        {
            log.LogError(ex, "Không ghi được tin hệ thống vào kênh phòng {Room}", roomId);
        }
    }
}
