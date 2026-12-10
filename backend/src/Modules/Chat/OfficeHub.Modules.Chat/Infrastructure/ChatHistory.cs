using Microsoft.EntityFrameworkCore;
using OfficeHub.Modules.Chat.Domain;

namespace OfficeHub.Modules.Chat.Infrastructure;

/// <summary>Kết quả xoá lịch sử: hội thoại sau khi đặt mốc + tin hệ thống "X đã xoá lịch sử trò chuyện".</summary>
public sealed record HistoryCleared(Conversation Conversation, long ClearedSeq, Message SystemMessage);

/// <summary>
/// Xoá lịch sử trò chuyện (TEST-287): xoá MỀM theo mốc <c>Seq</c> cho mọi thành viên — <c>ClearedSeq</c> = tin mới nhất, không xoá dòng tin / tệp / file S3.
/// Người gọi đã được kiểm tra quyền (<see cref="ChatHistoryRules.CanClear"/>). Tách khỏi endpoint để test bằng EF InMemory.
/// </summary>
public sealed class ChatHistory(ChatDbContext db, TimeProvider clock)
{
    /// <summary>
    /// Đặt mốc + ghi tin hệ thống (seq &gt; mốc nên vẫn hiện). Sau mốc không có tin nào của người (chỉ tin hệ thống, hoặc hội thoại trống)
    /// → null: không có gì để xoá (endpoint trả 204, gọi lại nhiều lần không sinh thêm tin hệ thống). Postgres: khoá dòng hội thoại
    /// (<c>FOR UPDATE</c>) để hai người xoá cùng lúc không ghi hai mốc / hai tin hệ thống.
    /// </summary>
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

        // Mốc = tin lớn nhất đang có (kể cả tin vừa lưu mà LastSeq chưa kịp tiến) — tin gửi sau thời điểm này vẫn hiện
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
