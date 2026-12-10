using System.Security.Claims;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.AspNetCore.Routing;
using OfficeHub.BuildingBlocks.Auth;
using OfficeHub.BuildingBlocks.Http;
using OfficeHub.BuildingBlocks.Storage;
using OfficeHub.Modules.Chat.Domain;
using OfficeHub.Modules.Chat.Infrastructure;

namespace OfficeHub.Modules.Chat.Features;

/// <summary>
/// Ngăn cài đặt hội thoại: kho Ảnh / Tệp / Link (TEST-285), đổi ảnh + tên nhóm (TEST-286), xoá lịch sử (TEST-287). Quyền như đọc tin —
/// người ngoài hội thoại nhận 404.
/// Không nằm trong allowlist token AI (AccessTokenAuth); token AI gọi tới đây cũng bị từ chối.
/// </summary>
public static class ConversationSettingsEndpoints
{
    private const string WebOnly = "Ngăn cài đặt hội thoại chỉ dùng trên web";

    public static void Map(RouteGroupBuilder g)
    {
        g.MapGet("/conversations/{id}/library", LibraryAsync);
        g.MapPatch("/conversations/{id}", UpdateGroupAsync);
        g.MapDelete("/conversations/{id}/messages", ClearHistoryAsync);
    }

    /// <summary><c>?kind=media|files|links&amp;before=&lt;seq&gt;&amp;take=</c> — mới nhất trước, <c>take</c> ≤ <see cref="ChatRules.LibraryMaxTake"/> tin.</summary>
    private static async Task<Results<Ok<LibraryPageDto>, ProblemHttpResult, ValidationProblem>> LibraryAsync(string id, string? kind, long? before, int? take,
        ClaimsPrincipal user, ChatDbContext db, ChatStore store, IFileStorage files, CancellationToken ct)
    {
        if (user.IsAccessToken())
            return TypedResults.Problem("Kho ảnh / tệp / link chỉ xem trên web", statusCode: StatusCodes.Status403Forbidden);
        var me = user.GetUserId() ?? throw new InvalidOperationException("Thiếu tài khoản");
        if (ChatRules.ParseLibraryKind(kind) is not { } k)
            return new Validation().Add("kind", "Chọn loại kho: media, files hoặc links").Problem();
        var conv = await store.ResolveAsync(id, ct);
        var page = conv is null ? null : await ChatLibrary.PageAsync(db, conv, me, k, before, take,
            a => files.GetDownloadUrlAsync(a.FileKey, a.FileName, inline: a.IsImage, ChatRules.AttachmentUrlTtl), ct);
        return page is null ? Problems.NotFound("hội thoại") : TypedResults.Ok(page);
    }

    /// <summary>
    /// Đổi tên / ảnh nhóm (TEST-286) — MỌI thành viên nhóm. Chỉ <c>Group</c> (loại khác → 400), người ngoài → 404. Ảnh qua vé <c>POST /uploads</c>
    /// (JPEG / PNG / WebP ≤ 10 MB) → server cắt vuông 256 px JPEG; ảnh hỏng → 422. Mỗi thay đổi thật ghi một tin hệ thống.
    /// Hub Realtime <c>UpdateGroup</c> gọi lại route này bằng cookie rồi phát <c>ConversationUpdated</c> + tin hệ thống.
    /// </summary>
    private static async Task<Results<Ok<GroupChangeResultDto>, ProblemHttpResult, ValidationProblem>> UpdateGroupAsync(string id, UpdateGroupRequest req,
        ClaimsPrincipal user, ChatStore store, ChatGroups groups, CancellationToken ct)
    {
        if (user.IsAccessToken()) return TypedResults.Problem(WebOnly, statusCode: StatusCodes.Status403Forbidden);
        var me = user.GetUserId() ?? throw new InvalidOperationException("Thiếu tài khoản");
        var conv = await store.ResolveAsync(id, ct);
        if (conv is null || !await store.CanAccessAsync(conv, me, ct)) return Problems.NotFound("hội thoại");
        if (conv.Type != ConversationType.Group) return new Validation().Add("id", "Chỉ nhóm chat mới đổi được ảnh / tên").Problem();

        var (change, error) = await groups.UpdateAsync(conv, me, ChatEndpoints.ActorName(user), req.Title, req.AvatarUploadId, req.RemoveAvatar == true, ct);
        if (error is not null)
            return error.Field is { } f ? new Validation().Add(f, error.Message).Problem() : ChatEndpoints.GroupProblem(error);
        // Tin hệ thống do chính mình gây ra không tính là chưa đọc với mình
        if (change!.SystemMessages.Count > 0) await store.MarkReadAsync(conv.Id, me, change.SystemMessages[^1].Seq, ct);
        return TypedResults.Ok(await ChatEndpoints.GroupResultAsync(change!, me, store, ct, user));
    }

    /// <summary>
    /// Xoá lịch sử trò chuyện (TEST-287) — xoá MỀM với MỌI thành viên: đặt mốc <c>ClearedSeq</c> = tin mới nhất, chỉ tin sau mốc còn hiện
    /// (dòng tin / tệp / file S3 giữ nguyên). Quyền: 1-1 → một trong hai người; nhóm → chủ nhóm; kênh phòng / Toàn văn phòng → HR.
    /// Không xem được hội thoại → 404; xem được nhưng không có quyền → 403. Sau mốc chưa có tin mới của người → 204 (idempotent).
    /// Hub Realtime <c>ClearConversation</c> gọi lại route này bằng cookie rồi phát <c>ConversationCleared</c> + tin hệ thống.
    /// </summary>
    private static async Task<Results<Ok<ClearHistoryResultDto>, NoContent, ProblemHttpResult>> ClearHistoryAsync(string id,
        ClaimsPrincipal user, ChatStore store, ChatHistory history, CancellationToken ct)
    {
        if (user.IsAccessToken()) return TypedResults.Problem(WebOnly, statusCode: StatusCodes.Status403Forbidden);
        var me = user.GetUserId() ?? throw new InvalidOperationException("Thiếu tài khoản");
        var conv = await store.ResolveAsync(id, ct);
        if (conv is null || !await store.CanAccessAsync(conv, me, ct)) return Problems.NotFound("hội thoại");
        if (!ChatHistoryRules.CanClear(conv.Type, me, conv.OwnerId, user.IsHr()))
            return TypedResults.Problem(ChatHistoryRules.ForbiddenMessage, statusCode: StatusCodes.Status403Forbidden);

        if (await history.ClearAsync(conv, me, ChatEndpoints.ActorName(user), ct) is not { } done) return TypedResults.NoContent();
        // Tin hệ thống do chính mình gây ra không tính là chưa đọc với mình
        await store.MarkReadAsync(conv.Id, me, done.SystemMessage.Seq, ct);
        return TypedResults.Ok(new ClearHistoryResultDto(conv.Id, conv.Type, conv.RoomId, store.RoomNameOf(conv), done.ClearedSeq,
            await store.ToDtoAsync(done.SystemMessage), await store.RecipientsAsync(conv, ct)));
    }
}
