using Microsoft.EntityFrameworkCore;
using OfficeHub.Modules.Chat.Domain;

namespace OfficeHub.Modules.Chat.Infrastructure;

public sealed record HistoryCleared(Conversation Conversation, long ClearedSeq, Message SystemMessage);

public sealed class ChatHistory(ChatDbContext db, TimeProvider clock)
{
    public async Task<HistoryCleared?> ClearAsync(Conversation conv, Guid me, string actorName, CancellationToken ct)
    {
        var relational = db.Database.IsRelational();
        await using var tx = relational ? await db.Database.BeginTransactionAsync(ct) : null;
        if (relational)
        {
            await db.Database.ExecuteSqlInterpolatedAsync($"SELECT 1 FROM chat.conversations WHERE \"Id\" = {conv.Id} FOR UPDATE", ct);
            await db.Entry(conv).ReloadAsync(ct);
        }
        var after = conv.ClearedSeq ?? 0;
        var msgs = db.Messages.Where(m => m.ConversationId == conv.Id && m.Seq > after);
        if (!await msgs.AnyAsync(m => m.SenderId != Guid.Empty, ct)) return null;

        var mark = Math.Max(conv.LastSeq, await msgs.MaxAsync(m => (long?)m.Seq, ct) ?? 0);
        var now = clock.GetUtcNow();
        conv.ClearedSeq = mark;
        conv.ClearedAt = now;
        conv.ClearedBy = me;
        var sys = ChatGroups.SystemMessage(conv.Id, ChatHistoryRules.ClearedText(actorName), now);
        db.Messages.Add(sys);
        await db.SaveChangesAsync(ct);
        await ChatGroups.BumpLastAsync(db, conv, [sys], now, ct);
        if (tx is not null) await tx.CommitAsync(ct);
        return new HistoryCleared(conv, mark, sys);
    }
}
