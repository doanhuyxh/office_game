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
/// Ngăn cài đặt hội thoại (TEST-285): kho Ảnh / Tệp / Link. Quyền như đọc tin — người ngoài hội thoại nhận 404.
/// Không nằm trong allowlist token AI (AccessTokenAuth); token AI gọi tới đây cũng bị từ chối.
/// </summary>
public static class ConversationSettingsEndpoints
{
    public static void Map(RouteGroupBuilder g)
    {
        g.MapGet("/conversations/{id}/library", LibraryAsync);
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
}
