using System.Security.Claims;

namespace OfficeHub.Modules.Projects.Contracts;

public sealed record CommentFileRef(Guid Id, string FileKey, string FileName, string ContentType, long Size, bool IsImage);

public interface ICommentFileLookup
{
    Task<CommentFileRef?> FindVisibleAsync(Guid attachmentId, ClaimsPrincipal user, CancellationToken ct = default);
}
