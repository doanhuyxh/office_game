using System.Collections.Concurrent;
using Microsoft.AspNetCore.Http;
using Microsoft.EntityFrameworkCore;
using OfficeHub.BuildingBlocks.Security;
using OfficeHub.Modules.Assets.Domain;

namespace OfficeHub.Modules.Assets.Infrastructure;

internal sealed record SocialCallError(int Status, string Message);

internal sealed class SocialCommentService(AssetsDbContext db, IFacebookGraph graph, IFieldEncryptor enc, AssetClock clock, SocialService social)
{
    private static readonly ConcurrentDictionary<string, SemaphoreSlim> ReplyLocks = new();

    public static string? ReplyBlockedReason(SocialPage page, SocialAccount account, SocialPagePost row) =>
        SocialRules.CannotReply(page.IsActive, page.TokenEncrypted is not null, row.DeletedAt is not null, account.TokenStatus,
            SocialRules.ParsePermissions(account.TokenPermissions));

    public async Task<(FbCommentPage? Page, SocialCallError? Error)> ListAsync(SocialPage page, SocialPagePost row, string? commentId, string? after,
        CancellationToken ct)
    {
        if (row.DeletedAt is not null) return (null, new(StatusCodes.Status404NotFound, "Bài viết không còn trên Facebook"));
        if (SocialRules.CannotModeratePagePost(page.IsActive, page.TokenEncrypted is not null, false) is { } blocked)
            return (null, new(StatusCodes.Status409Conflict, blocked));
        try
        {
            return (await graph.CommentsAsync(commentId ?? row.ExternalPostId, enc.Decrypt(page.TokenEncrypted!), commentId is null, after,
                SocialRules.CommentsPageSize, ct), null);
        }
        catch (GraphException g) { return (null, await FailAsync(page, row, commentId, g, ct)); }
        catch (Exception ex) when (ex is HttpRequestException or TaskCanceledException && !ct.IsCancellationRequested)
        {
            return (null, NetworkError);
        }
    }

    public async Task<(SocialCommentReply? Reply, bool Duplicate, SocialCallError? Error)> ReplyAsync(SocialPage page, SocialAccount account,
        SocialPagePost row, string commentId, string message, Guid userId, string byName, CancellationToken ct)
    {
        if (row.DeletedAt is not null) return (null, false, new(StatusCodes.Status404NotFound, "Bài viết không còn trên Facebook"));
        if (ReplyBlockedReason(page, account, row) is { } blocked) return (null, false, new(StatusCodes.Status409Conflict, blocked));
        var msg = SocialRules.NormalizeReply(message);
        var gate = ReplyLocks.GetOrAdd($"{userId:N}:{commentId}", _ => new SemaphoreSlim(1, 1));
        await gate.WaitAsync(ct);
        try
        {
            var now = clock.Now;
            var since = now - SocialRules.ReplyDedupeWindow;
            var recent = await db.SocialCommentReplies.AsNoTracking()
                .Where(r => r.FacebookCommentId == commentId && r.ByUserId == userId && r.CreatedAt >= since)
                .OrderByDescending(r => r.CreatedAt).ToListAsync(ct);
            if (recent.FirstOrDefault(r => SocialRules.IsDuplicateReply(r.Message, r.CreatedAt, msg, now)) is { } dup) return (dup, true, null);

            string replyId;
            try { replyId = await graph.ReplyCommentAsync(commentId, enc.Decrypt(page.TokenEncrypted!), msg, ct); }
            catch (GraphException g) { return (null, false, await FailAsync(page, row, commentId, g, ct)); }
            catch (Exception ex) when (ex is HttpRequestException or TaskCanceledException && !ct.IsCancellationRequested)
            {
                return (null, false, NetworkError);
            }

            var reply = new SocialCommentReply
            {
                PagePostId = row.Id, FacebookCommentId = commentId, ReplyFacebookId = replyId, Message = msg, ByUserId = userId,
                ByName = byName.Length <= 200 ? byName : byName[..200], CreatedAt = clock.Now,
            };
            db.SocialCommentReplies.Add(reply);
            await db.SaveChangesAsync(ct);
            return (reply, false, null);
        }
        finally { gate.Release(); }
    }

    public async Task<Dictionary<string, SocialCommentReply>> RepliesByFacebookIdAsync(IEnumerable<string> ids, CancellationToken ct)
    {
        var list = ids.Distinct().ToList();
        if (list.Count == 0) return [];
        return (await db.SocialCommentReplies.AsNoTracking().Where(r => list.Contains(r.ReplyFacebookId)).ToListAsync(ct))
            .DistinctBy(r => r.ReplyFacebookId).ToDictionary(r => r.ReplyFacebookId);
    }

    private static readonly SocialCallError NetworkError = new(StatusCodes.Status502BadGateway, "Không gọi được Facebook, thử lại");

    private async Task<SocialCallError> FailAsync(SocialPage page, SocialPagePost row, string? commentId, GraphException g, CancellationToken ct)
    {
        var e = g.Error;
        if (SocialRules.IsPostGone(e.HttpStatus, e.Code, e.Subcode))
        {
            if (commentId is not null) return new(StatusCodes.Status404NotFound, "Bình luận không còn trên Facebook");
            await social.MarkDeletedAsync(page, row, null, ct);
            return new(StatusCodes.Status404NotFound, "Bài viết không còn trên Facebook");
        }
        if (SocialRules.IsTokenError(e.Code))
        {
            var account = await db.SocialAccounts.FirstAsync(a => a.Id == page.AccountId, ct);
            await social.MarkTokenInvalidAsync(account, e.Message, ct);
            return new(StatusCodes.Status409Conflict, $"Token BM không còn dùng được ({e.Message}) — HR cần cập nhật token tại Tài sản → MXH");
        }
        return new(e.Code == 100 ? StatusCodes.Status400BadRequest : StatusCodes.Status409Conflict, SocialRules.CommentError(e.Code, e.Message));
    }
}
