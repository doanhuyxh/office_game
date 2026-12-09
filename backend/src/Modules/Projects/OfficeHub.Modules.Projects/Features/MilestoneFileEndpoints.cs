using System.Security.Claims;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.AspNetCore.Routing;
using Microsoft.EntityFrameworkCore;
using OfficeHub.BuildingBlocks.Http;
using OfficeHub.BuildingBlocks.Imaging;
using OfficeHub.BuildingBlocks.Security;
using OfficeHub.BuildingBlocks.Storage;
using OfficeHub.Modules.Projects.Domain;
using OfficeHub.Modules.Projects.Infrastructure;

namespace OfficeHub.Modules.Projects.Features;

/// <param name="Url">Link presigned (hạn <see cref="CommentFileRules.AttachmentUrlTtl"/>) — ảnh xem trong trình duyệt, tệp khác tải về.</param>
/// <param name="PreviewKind">Cách xem trước trên web (<see cref="MilestoneFileRules.PreviewKind"/>): image · pdf · docx · html · text · none (chỉ tải về).</param>
public sealed record MilestoneAttachmentDto(Guid Id, string FileName, string ContentType, long Size, bool IsImage, string PreviewKind, string Url, string UploadedByName,
    DateTimeOffset UploadedAt);
public sealed record MilestoneAttachRequest(List<Guid>? UploadIds);

/// <summary>
/// Biên bản / ảnh nghiệm thu mốc (TEST-277), dùng lại cơ chế tệp bình luận việc (TEST-153): xin vé → PUT thẳng S3 → gắn <c>uploadIds</c> vào mốc
/// (ở đây hoặc trong <c>POST /milestones/{mid}/accept</c>). DB chỉ giữ khoá S3. Thêm / xoá: quản lý dự án + HR, dự án đang chạy (đóng → 409);
/// xem / tải: ai xem được dự án. Tối đa <see cref="MilestoneFileRules.MaxAttachments"/> tệp / mốc; được thêm cả sau khi đã nghiệm thu.
/// </summary>
internal static class MilestoneFileEndpoints
{
    public static void Map(RouteGroupBuilder g)
    {
        g.MapPost("/milestones/{mid:guid}/uploads", CreateUploadAsync);
        g.MapPost("/milestones/{mid:guid}/attachments", AttachAsync);
        g.MapGet("/milestone-attachments/{id:guid}", InfoAsync);
        g.MapGet("/milestone-attachments/{id:guid}/preview", PreviewAsync);
        g.MapGet("/milestone-attachments/{id:guid}/content", ContentAsync);
        g.MapDelete("/milestone-attachments/{id:guid}", DeleteAsync);
    }

    /// <summary>
    /// Mốc mà người gọi được thêm / xoá tệp: không thấy → <c>M</c> null (404); không phải quản lý / HR → 403; dự án đóng → 409 (ở <c>Problem</c>).
    /// </summary>
    private static async Task<(Milestone? M, ProblemHttpResult? Problem)> EditableAsync(Guid mid, ClaimsPrincipal user, ProjectsDbContext db, ProjectAccess access,
        CancellationToken ct)
    {
        var v = await access.ViewerAsync(user, ct);
        var m = await db.Milestones.AsNoTracking().FirstOrDefaultAsync(x => x.Id == mid, ct);
        var p = m is null ? null : await db.Projects.AsNoTracking().FirstOrDefaultAsync(x => x.Id == m.ProjectId, ct);
        if (m is null || p is null || !v.CanSee(p.Id)) return (null, null);
        if (!v.CanManage(p.Id)) return (m, ProjectEndpoints.Forbidden("Chỉ quản lý dự án hoặc HR được thêm / xoá tệp nghiệm thu"));
        if (p.Status != ProjectStatus.Active) return (m, Problems.Conflict("Dự án đã đóng"));
        return (m, null);
    }

    private static async Task<Results<Ok<CommentUploadTicketDto>, NotFound, ValidationProblem, ProblemHttpResult>> CreateUploadAsync(Guid mid, CommentUploadRequest req, ClaimsPrincipal user, ProjectsDbContext db, ProjectAccess access,
        IFileStorage files, ProjectClock clock, CancellationToken ct)
    {
        var (m, problem) = await EditableAsync(mid, user, db, access, ct);
        if (m is null) return TypedResults.NotFound();
        if (problem is not null) return problem;
        if (!MilestoneFileRules.HasRoom(await db.MilestoneAttachments.CountAsync(a => a.MilestoneId == mid, ct)))
            return new Validation().Add("uploadIds", MilestoneFileRules.TooMany).Problem();

        var name = CommentFileRules.CleanFileName(req.FileName);
        var contentType = FileTypes.ContentTypeFor(name); // theo đuôi, không tin trình duyệt (TEST-13)
        var val = new Validation();
        foreach (var (field, message) in CommentFileRules.ValidateUpload(name, contentType, req.Size)) val.Add(field, message);
        if (val.Failed) return val.Problem();

        var now = clock.Now;
        // Vé bỏ dở (xin link nhưng không gắn vào mốc): xoá vé + file mồ côi (key chính + key tạm)
        await UploadCleanup.PurgeAsync(db.MilestoneUploadTickets, x => x.CreatedAt < now - CommentFileRules.TicketCleanupAfter, x => x.CreatedAt, x => x.FileKey, files, db, ct);
        var v = await access.ViewerAsync(user, ct);
        var ticket = new MilestoneUploadTicket { MilestoneId = mid, UserId = v.UserId, FileName = name, ContentType = contentType, Size = req.Size, CreatedAt = now, FileKey = "" };
        ticket.FileKey = MilestoneFileRules.FileKey(m.ProjectId, m.Id, ticket.Id, name);
        db.MilestoneUploadTickets.Add(ticket);
        await db.SaveChangesAsync(ct);
        var url = await files.GetUploadUrlAsync(ticket.FileKey, contentType, CommentFileRules.UploadUrlTtl);
        return TypedResults.Ok(new CommentUploadTicketDto(ticket.Id, url, contentType, now + CommentFileRules.UploadUrlTtl));
    }

    private static async Task<Results<Ok<List<MilestoneAttachmentDto>>, NotFound, ValidationProblem, ProblemHttpResult>> AttachAsync(Guid mid, MilestoneAttachRequest r, ClaimsPrincipal user, ProjectsDbContext db, ProjectAccess access,
        IFileStorage files, ProjectClock clock, CancellationToken ct)
    {
        var (m, problem) = await EditableAsync(mid, user, db, access, ct);
        if (m is null) return TypedResults.NotFound();
        if (problem is not null) return problem;
        var ids = (r.UploadIds ?? []).Where(u => u != Guid.Empty).Distinct().ToList();
        if (ids.Count == 0) return new Validation().Add("uploadIds", "Chọn ít nhất một tệp").Problem();
        var v = await access.ViewerAsync(user, ct);
        var (invalid, notReady) = await AttachTicketsAsync(mid, ids, v, db, files, clock.Now, ct);
        if (invalid is not null) return invalid;
        if (notReady is not null) return notReady;
        await db.SaveChangesAsync(ct);
        return TypedResults.Ok((await ListAsync([mid], db, files, ct)).GetValueOrDefault(mid) ?? []);
    }

    /// <summary>
    /// Gắn các vé của tôi (<paramref name="uploadIds"/>) vào mốc — kiểm số tệp, xác nhận từng tệp đã PUT (<see cref="CommentFileEndpoints.PromoteAsync"/>),
    /// thêm dòng tệp + xoá vé vào change tracker (nơi gọi SaveChanges). Lỗi → <c>Invalid</c> (400) / <c>NotReady</c> (409), chưa ghi gì. Quyền / trạng thái dự án đã kiểm ở nơi gọi.
    /// </summary>
    internal static async Task<(ValidationProblem? Invalid, ProblemHttpResult? NotReady)> AttachTicketsAsync(Guid mid, List<Guid> uploadIds, ProjectViewer v, ProjectsDbContext db, IFileStorage files, DateTimeOffset now,
        CancellationToken ct)
    {
        if (uploadIds.Count == 0) return (null, null);
        var existing = await db.MilestoneAttachments.CountAsync(a => a.MilestoneId == mid, ct);
        if (MilestoneFileRules.CountError(existing, uploadIds.Count) is { } tooMany) return (new Validation().Add("uploadIds", tooMany).Problem(), null);
        var tickets = await db.MilestoneUploadTickets.Where(x => uploadIds.Contains(x.Id) && x.UserId == v.UserId && x.MilestoneId == mid).ToListAsync(ct);
        if (tickets.Count != uploadIds.Count) return (new Validation().Add("uploadIds", "Tệp đính kèm không hợp lệ hoặc đã hết hạn — tải lại tệp").Problem(), null);
        var rows = new List<MilestoneAttachment>();
        foreach (var x in tickets.OrderBy(x => uploadIds.IndexOf(x.Id)))
        {
            var (size, invalid, notReady) = await CommentFileEndpoints.PromoteAsync(files, x.FileKey, x.FileName, x.ContentType, ct);
            if (invalid is not null) return (new Validation().Add("uploadIds", invalid).Problem(), null);
            if (notReady is not null) return (null, Problems.Conflict(notReady));
            rows.Add(new MilestoneAttachment
            {
                MilestoneId = mid, FileKey = x.FileKey, FileName = x.FileName, ContentType = x.ContentType, Size = size, IsImage = CommentFileRules.IsImage(x.ContentType),
                UploadedByName = v.Name, UploadedAt = now,
            });
        }
        db.MilestoneAttachments.AddRange(rows);
        db.MilestoneUploadTickets.RemoveRange(tickets);
        return (null, null);
    }

    private static async Task<Results<NoContent, NotFound, ProblemHttpResult>> DeleteAsync(Guid id, ClaimsPrincipal user, ProjectsDbContext db, ProjectAccess access, IFileStorage files, CancellationToken ct)
    {
        var a = await db.MilestoneAttachments.FirstOrDefaultAsync(x => x.Id == id, ct);
        if (a is null) return TypedResults.NotFound();
        var (m, problem) = await EditableAsync(a.MilestoneId, user, db, access, ct);
        if (m is null) return TypedResults.NotFound();
        if (problem is not null) return problem;
        db.MilestoneAttachments.Remove(a);
        await db.SaveChangesAsync(ct);
        await CommentFileEndpoints.DeleteFilesAsync(files, [a.FileKey], ct);
        return TypedResults.NoContent();
    }

    /// <summary>Thông tin một tệp + link hạn ngắn (<see cref="CommentFileRules.AiAttachmentUrlTtl"/>). Người xem được dự án.</summary>
    private static async Task<Results<Ok<MilestoneAttachmentDto>, NotFound>> InfoAsync(Guid id, ClaimsPrincipal user, ProjectsDbContext db, ProjectAccess access,
        IFileStorage files, CancellationToken ct)
    {
        var a = await VisibleAsync(id, user, db, access, ct);
        if (a is null) return TypedResults.NotFound();
        var url = await files.GetDownloadUrlAsync(a.FileKey, a.FileName, inline: a.IsImage, CommentFileRules.AiAttachmentUrlTtl);
        return TypedResults.Ok(ToDto(a, url));
    }

    /// <summary>Ảnh thu nhỏ JPEG cạnh dài ≤ <paramref name="max"/> (mặc định / tối đa 1280). Không phải ảnh → 400; ảnh hỏng → 422.</summary>
    private static async Task<Results<FileContentHttpResult, NotFound, ProblemHttpResult>> PreviewAsync(Guid id, int? max, ClaimsPrincipal user, HttpContext http,
        ProjectsDbContext db, ProjectAccess access, IFileStorage files, CancellationToken ct)
    {
        var a = await VisibleAsync(id, user, db, access, ct);
        if (a is null) return TypedResults.NotFound();
        if (!a.IsImage) return TypedResults.Problem("Tệp không phải ảnh — dùng link tải về", statusCode: StatusCodes.Status400BadRequest);
        await using var src = await files.OpenReadAsync(a.FileKey, ct);
        var thumb = ImageThumbnail.ToJpeg(src, Math.Clamp(max ?? CommentFileRules.PreviewMaxSide, CommentFileRules.PreviewMinSide, CommentFileRules.PreviewMaxSide));
        if (thumb is null) return TypedResults.Problem("Không đọc được ảnh (hỏng hoặc quá lớn)", statusCode: StatusCodes.Status422UnprocessableEntity);
        http.Response.Headers.CacheControl = "private, no-store";
        return TypedResults.File(thumb.Data, thumb.ContentType);
    }

    /// <summary>
    /// Nội dung để xem trước trên web (TEST-284), cùng domain + cookie (iframe PDF / fetch). Quyền như <see cref="VisibleAsync"/> (không xem được dự án → 404).
    /// pdf → <c>application/pdf</c> inline (trình xem PDF của trình duyệt; nginx cho đúng đường này nhúng SAMEORIGIN) · docx → byte gốc
    /// <c>application/octet-stream</c> (FE dựng bằng docx-preview) · html → bản đã làm sạch <see cref="HtmlPreview"/> dạng <c>text/plain</c>
    /// (<c>raw=true</c> = mã gốc) · text → <c>text/plain</c>. Ảnh / loại khác → 400; HTML / chữ &gt; 2 MB → 400. Không bao giờ trả <c>text/html</c>
    /// (giữ ràng buộc TEST-13); <c>nosniff</c> + <c>no-store</c>; CSP <c>sandbox</c> trừ PDF (Chrome không chạy trình xem PDF trong tài liệu sandbox).
    /// </summary>
    private static async Task<Results<FileContentHttpResult, NotFound, ProblemHttpResult>> ContentAsync(Guid id, bool? raw, ClaimsPrincipal user, HttpContext http,
        ProjectsDbContext db, ProjectAccess access, IFileStorage files, CancellationToken ct)
    {
        var a = await VisibleAsync(id, user, db, access, ct);
        if (a is null) return TypedResults.NotFound();
        var kind = MilestoneFileRules.PreviewKind(a.FileName);
        if (MilestoneFileRules.ContentError(kind, a.Size) is { } error) return TypedResults.Problem(error, statusCode: StatusCodes.Status400BadRequest);

        await using var src = await files.OpenReadAsync(a.FileKey, ct);
        var bytes = src.ToArray();
        var h = http.Response.Headers;
        h.XContentTypeOptions = "nosniff";
        h.CacheControl = "private, no-store";
        if (kind != MilestoneFileRules.Preview.Pdf) h.ContentSecurityPolicy = "sandbox";
        const string text = "text/plain; charset=utf-8";
        switch (kind)
        {
            case MilestoneFileRules.Preview.Pdf:
                var cd = new Microsoft.Net.Http.Headers.ContentDispositionHeaderValue("inline");
                cd.SetHttpFileName(a.FileName); // filename (ASCII) + filename*=UTF-8'' (tên tiếng Việt) — tab mới / lưu từ trình xem PDF đúng tên
                h.ContentDisposition = cd.ToString();
                return TypedResults.File(bytes, "application/pdf");
            case MilestoneFileRules.Preview.Docx:
                return TypedResults.File(bytes, FileTypes.OctetStream);
            case MilestoneFileRules.Preview.Html:
                if (bytes.LongLength > MilestoneFileRules.MaxTextPreviewSize) return TypedResults.Problem(MilestoneFileRules.TooLargeToPreview, statusCode: StatusCodes.Status400BadRequest);
                var html = HtmlPreview.Decode(bytes);
                if (raw == true) return TypedResults.File(System.Text.Encoding.UTF8.GetBytes(html), text);
                var (clean, removed) = HtmlPreview.Sanitize(html);
                h[RemovedHeader] = removed.ToString(System.Globalization.CultureInfo.InvariantCulture); // dải "Chế độ an toàn … (N mục)"
                return TypedResults.File(System.Text.Encoding.UTF8.GetBytes(clean), text);
            default: // text
                if (bytes.LongLength > MilestoneFileRules.MaxTextPreviewSize) return TypedResults.Problem(MilestoneFileRules.TooLargeToPreview, statusCode: StatusCodes.Status400BadRequest);
                return TypedResults.File(System.Text.Encoding.UTF8.GetBytes(HtmlPreview.Decode(bytes)), text);
        }
    }

    /// <summary>Số mục bản xem HTML đã bỏ (script, thẻ, thuộc tính, CSS, link, ảnh ngoài) — FE hiện "(N mục)".</summary>
    internal const string RemovedHeader = "X-Preview-Removed";

    private static MilestoneAttachmentDto ToDto(MilestoneAttachment a, string url) =>
        new(a.Id, a.FileName, a.ContentType, a.Size, a.IsImage, MilestoneFileRules.PreviewKind(a.FileName), url, a.UploadedByName, a.UploadedAt);

    /// <summary>Tệp của mốc thuộc dự án tôi xem được; không → null (404, không lộ tệp tồn tại).</summary>
    private static async Task<MilestoneAttachment?> VisibleAsync(Guid id, ClaimsPrincipal user, ProjectsDbContext db, ProjectAccess access, CancellationToken ct)
    {
        var row = await (from a in db.MilestoneAttachments.AsNoTracking()
                         join m in db.Milestones.AsNoTracking() on a.MilestoneId equals m.Id
                         where a.Id == id
                         select new { a, m.ProjectId }).FirstOrDefaultAsync(ct);
        if (row is null) return null;
        var v = await access.ViewerAsync(user, ct);
        return v.CanSee(row.ProjectId) ? row.a : null;
    }

    /// <summary>Tệp của các mốc kèm link presigned web (60 phút), theo thứ tự tải lên.</summary>
    internal static async Task<Dictionary<Guid, List<MilestoneAttachmentDto>>> ListAsync(IReadOnlyCollection<Guid> milestoneIds, ProjectsDbContext db, IFileStorage files,
        CancellationToken ct)
    {
        var rows = milestoneIds.Count == 0 ? []
            : await db.MilestoneAttachments.AsNoTracking().Where(a => milestoneIds.Contains(a.MilestoneId)).OrderBy(a => a.UploadedAt).ThenBy(a => a.Id).ToListAsync(ct);
        var result = new Dictionary<Guid, List<MilestoneAttachmentDto>>();
        foreach (var a in rows)
        {
            var url = await files.GetDownloadUrlAsync(a.FileKey, a.FileName, inline: a.IsImage, CommentFileRules.AttachmentUrlTtl);
            if (!result.TryGetValue(a.MilestoneId, out var list)) result[a.MilestoneId] = list = [];
            list.Add(ToDto(a, url));
        }
        return result;
    }
}
