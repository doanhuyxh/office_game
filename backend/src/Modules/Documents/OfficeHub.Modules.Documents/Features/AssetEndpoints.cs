using System.Security.Claims;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.AspNetCore.Routing;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;
using OfficeHub.BuildingBlocks.Http;
using OfficeHub.BuildingBlocks.Security;
using OfficeHub.BuildingBlocks.Storage;
using OfficeHub.Modules.Approval.Contracts;
using OfficeHub.Modules.Documents.Domain;
using OfficeHub.Modules.Documents.Infrastructure;
using OfficeHub.Modules.Identity.Contracts;
using OfficeHub.BuildingBlocks.Auth;
using OfficeHub.Modules.Organization.Contracts;

namespace OfficeHub.Modules.Documents.Features;

internal static class AssetEndpoints
{
    public static void Map(RouteGroupBuilder g)
    {
        g.MapPost("/uploads", CreateUploadAsync);
        g.MapGet("/assets", ListAsync);
        g.MapPost("/assets", CreateAsync);
        g.MapPost("/assets/text", CreateTextAsync);
        g.MapGet("/assets/{id:guid}", GetAsync);
        g.MapPut("/assets/{id:guid}", UpdateAsync);
        g.MapPost("/assets/{id:guid}/versions", AddVersionAsync);
        g.MapGet("/assets/{id:guid}/file", FileAsync);
        g.MapGet("/assets/{id:guid}/protected-file", ProtectedFileAsync);
        g.MapGet("/assets/{id:guid}/html", HtmlAsync);
        g.MapGet("/assets/{id:guid}/text", TextAsync);
        g.MapGet("/assets/{id:guid}/approvers", ApproversAsync);
        g.MapGet("/assets/{id:guid}/access-log", AccessLogAsync);
        g.MapDelete("/assets/{id:guid}", TrashAsync);
        g.MapPost("/assets/{id:guid}/restore", RestoreAsync);
        g.MapDelete("/assets/{id:guid}/purge", PurgeAsync);
        g.MapPost("/assets/{id:guid}/submit", SubmitAsync);
        g.MapPost("/assets/{id:guid}/archive", ArchiveAsync);
        g.MapPut("/assets/{id:guid}/custodian", CustodianAsync);
        g.MapGet("/trash", TrashListAsync);
        g.MapGet("/recent", RecentAsync);
    }

    private static async Task<Results<Ok<UploadTicketDto>, ValidationProblem>> CreateUploadAsync(UploadRequest req, ClaimsPrincipal user,
        DocumentAccess access, DocumentsDbContext db, IFileStorage files, DocClock clock, CancellationToken ct)
    {
        var v = await access.ViewerAsync(user, ct);
        var name = DocumentRules.CleanFileName(req.FileName ?? "");
        var val = new Validation().Required(name, "fileName", "Tên file");
        if (name.Length > 0 && !DocumentRules.IsAllowedFile(name)) val.Add("fileName", $"Không nhận loại file {Path.GetExtension(name)} — chỉ tài liệu văn phòng, ảnh, video, âm thanh, file nén, thiết kế, khoá ký ứng dụng");
        else if (user.IsAccessToken() && DocumentRules.IsSigningFile(name)) val.Add("fileName", SigningViaAiMessage);
        if (req.Size <= 0) val.Add("size", "File rỗng");
        else if (req.Size > DocumentRules.MaxFileSize) val.Add("size", "File tối đa 5 GB");
        if (val.Failed) return val.Problem();

        var now = clock.Now;
        var since = now - DocumentRules.TicketCleanupAfter;
        var pending = await db.UploadTickets.Where(x => x.UserId == v.UserId && x.CreatedAt >= since)
            .GroupBy(_ => 1).Select(g => new { Count = g.Count(), Size = g.Sum(x => x.Size) }).FirstOrDefaultAsync(ct);
        if (pending is { } pd && (pd.Count >= DocumentRules.MaxPendingTickets || pd.Size + req.Size > DocumentRules.MaxPendingBytes))
            return val.Add("size", "Đang có quá nhiều file tải lên dở — hoàn tất hoặc đợi 24 giờ rồi thử lại").Problem();
        var contentType = FileTypes.ContentTypeFor(name);
        var t = new UploadTicket { FileName = name, ContentType = contentType, Size = req.Size, UserId = v.UserId, CreatedAt = now,
            FileKey = "" };
        t.FileKey = $"documents/{now:yyyy}/{now:MM}/{t.Id:N}/{DocumentRules.SafeKeyName(name)}";
        db.UploadTickets.Add(t);
        await db.SaveChangesAsync(ct);
        var url = await files.GetUploadUrlAsync(t.FileKey, contentType, DocumentRules.UploadUrlTtl);
        return TypedResults.Ok(new UploadTicketDto(t.Id, url, contentType, now + DocumentRules.UploadUrlTtl));
    }

    private const string SigningViaAiMessage = "File khoá ký ứng dụng (.jks / .keystore / .properties) không tải lên qua trợ lý AI";

    private static async Task<(UploadTicket? Ticket, long Size, ProblemHttpResult? Error)> ClaimTicketAsync(Guid ticketId, Viewer v, bool viaAi,
        DocumentsDbContext db, IFileStorage files, CancellationToken ct)
    {
        var t = await db.UploadTickets.FirstOrDefaultAsync(x => x.Id == ticketId && x.UserId == v.UserId, ct);
        if (t is null) return (null, 0, Problems.NotFound("phiên tải lên (đã hết hạn hoặc đã dùng)"));
        if (viaAi && DocumentRules.IsSigningFile(t.FileName)) return (null, 0, Http.Forbidden(SigningViaAiMessage));
        var check = await files.PromoteUploadAsync(t.FileKey, t.FileName, ct);
        if (check.Error is { } bad)
        {
            db.UploadTickets.Remove(t);
            await db.SaveChangesAsync(ct);
            return (null, 0, TypedResults.Problem(bad, statusCode: StatusCodes.Status400BadRequest));
        }
        if (check.Size is not { } size) return (null, 0, Problems.Conflict("File chưa tải lên xong — thử tải lại"));
        if (size > DocumentRules.MaxFileSize)
        {
            await files.DeleteAsync(t.FileKey, ct);
            return (null, 0, TypedResults.Problem("File tối đa 5 GB", statusCode: StatusCodes.Status400BadRequest));
        }
        return (t, size, null);
    }

    private static async Task<Results<Ok<PagedResult<AssetRowDto>>, ProblemHttpResult>> ListAsync(SpaceKind? spaceKind, Guid? spaceId, Guid? folderId,
        string? search, Guid? docTypeId, AssetKind? kind, AssetStatus? status, int? page, int? pageSize, ClaimsPrincipal user, DocumentAccess access,
        DocumentsDbContext db, CancellationToken ct)
    {
        var v = await access.ViewerAsync(user, ct);
        var q = db.Assets.AsNoTracking().Where(a => a.DeletedAt == null);
        var term = search?.Trim();
        if (spaceKind is { } sk)
        {
            if (!DocumentAccess.CanRead(v, sk, spaceId)) return Http.Forbidden();
            q = q.Where(a => a.SpaceKind == sk && a.SpaceId == spaceId);
            if (string.IsNullOrEmpty(term)) q = q.Where(a => a.FolderId == folderId);
        }
        else
        {
            if (string.IsNullOrEmpty(term)) return TypedResults.Problem("Nhập từ khoá để tìm trong mọi kho", statusCode: StatusCodes.Status400BadRequest);
            if (!v.IsHr)
            {
                var depts = v.Departments.Select(d => (Guid?)d).ToList();
                var projects = v.Projects.Keys.Select(p => (Guid?)p).ToList();
                q = q.Where(a => a.SpaceKind == SpaceKind.Company
                                 || (a.SpaceKind == SpaceKind.Department && depts.Contains(a.SpaceId))
                                 || (a.SpaceKind == SpaceKind.Project && projects.Contains(a.SpaceId)));
            }
        }
        if (!v.IsHr) q = q.Where(a => a.Classification == Classification.Internal || a.CreatedByUserId == v.UserId);
        if (!string.IsNullOrEmpty(term))
        {
            var s = Like.Contains(term);
            q = q.Where(a => EF.Functions.ILike(a.Title, s) || EF.Functions.ILike(a.Code, s) || (a.Description != null && EF.Functions.ILike(a.Description, s))
                             || (a.DocumentNumber != null && EF.Functions.ILike(a.DocumentNumber, s)) || a.Tags.Any(t => EF.Functions.ILike(t, s))
                             || a.Versions.Any(x => EF.Functions.ILike(x.FileName, s)));
        }
        if (docTypeId is { } dt) q = q.Where(a => a.DocTypeId == dt);
        if (kind is { } k) q = q.Where(a => a.Kind == k);
        if (status is { } st) q = q.Where(a => a.Status == st);
        var paged = await q.Include(a => a.Versions).OrderByDescending(a => a.UpdatedAt ?? a.CreatedAt).ThenByDescending(a => a.Id)
            .ToPagedAsync(page ?? 1, pageSize, ct);
        var types = await TypeNamesAsync(db, ct);
        return TypedResults.Ok(paged.Map(a => Row(a, types)));
    }

    internal static async Task<Dictionary<Guid, string>> TypeNamesAsync(DocumentsDbContext db, CancellationToken ct) =>
        await db.DocTypes.AsNoTracking().ToDictionaryAsync(t => t.Id, t => t.Name, ct);

    internal static AssetRowDto Row(Asset a, IReadOnlyDictionary<Guid, string> types)
    {
        var cur = a.Versions.OrderByDescending(x => x.Number).FirstOrDefault();
        return new(a.Id, a.Code, a.Title, a.Kind, a.Status, a.Classification, a.SpaceKind, a.SpaceId, a.FolderId, a.DocTypeId,
            types.GetValueOrDefault(a.DocTypeId, "?"), a.CurrentVersion, cur?.FileName ?? "", cur?.ContentType ?? "", cur?.Size ?? 0, a.TotalSize,
            a.Tags, a.CustodianName, a.CreatedByName, a.CreatedAt, a.UpdatedAt, a.DocumentNumber, a.RetentionUntil, a.DeletedAt);
    }

    private static async Task<Results<Ok<AssetDetailDto>, ValidationProblem, ProblemHttpResult>> CreateTextAsync(CreateTextAssetRequest req, ClaimsPrincipal user,
        DocumentAccess access, DocumentsDbContext db, IFileStorage files, IEmployeeDirectory dir, DocClock clock, CancellationToken ct)
    {
        var v = await access.ViewerAsync(user, ct);
        if (await access.SpaceAsync(req.SpaceKind, req.SpaceId, ct) is not { } space) return Problems.NotFound("kho tài liệu");
        if (!await access.CanWriteAsync(v, req.SpaceKind, req.SpaceId, ct)) return Http.Forbidden();
        if (req.FolderId is { } fid && !await db.Folders.AnyAsync(f => f.Id == fid && f.SpaceKind == req.SpaceKind && f.SpaceId == req.SpaceId, ct))
            return Problems.NotFound("thư mục");
        var title = req.Title?.Trim() ?? "";
        var format = (req.Format ?? "md").Trim().TrimStart('.').ToLowerInvariant();
        var val = new Validation().MaxLength(title, 300, "title", "Tiêu đề").MaxLength(req.Description, 4000, "description", "Mô tả");
        if (title.Length == 0) val.Add("title", "Nhập tiêu đề tài liệu");
        if (!DocumentRules.TextFormats.Contains(format)) val.Add("format", "Định dạng chỉ nhận md / txt / csv");
        if (string.IsNullOrWhiteSpace(req.Content)) val.Add("content", "Thiếu nội dung tài liệu");
        else if (req.Content.Length > DocumentRules.MaxTextContent) val.Add("content", $"Nội dung tối đa {DocumentRules.MaxTextContent:N0} ký tự");
        if (val.Failed) return val.Problem();

        var fileName = $"{(title.Length > 120 ? title[..120] : title)}.{format}";
        var contentType = FileTypes.ContentTypeFor(fileName);
        var kind = DocumentRules.KindOf(contentType, fileName);
        var type = req.DocTypeId is { } tid ? await db.DocTypes.FirstOrDefaultAsync(x => x.Id == tid && x.IsActive, ct) : await DefaultTypeAsync(db, kind, ct);
        if (type is null) return new Validation().Add("docTypeId", "Loại tài liệu không tồn tại").Problem();

        var now = clock.Now;
        var bytes = System.Text.Encoding.UTF8.GetBytes(req.Content!);
        var key = $"documents/{now:yyyy}/{now:MM}/{Guid.CreateVersion7():N}/{DocumentRules.SafeKeyName(fileName)}";
        using (var stream = new MemoryStream(bytes)) await files.UploadAsync(key, stream, contentType, ct);

        var today = clock.Today;
        var seq = await db.NextAsync($"asset:{today.Year}", ct);
        var a = new Asset
        {
            Code = DocumentRules.AssetCode(space.Code, today.Year, seq),
            Title = title,
            Description = string.IsNullOrWhiteSpace(req.Description) ? null : req.Description.Trim(),
            Tags = DocumentRules.NormalizeTags(req.Tags),
            SpaceKind = req.SpaceKind, SpaceId = req.SpaceId, FolderId = req.FolderId, DocTypeId = type.Id, Kind = kind,
            Status = AssetStatus.Draft, CurrentVersion = 1, TotalSize = bytes.Length, Classification = Classification.Internal,
            CustodianEmployeeId = v.Employee?.Id, CustodianName = v.Employee?.FullName,
            CreatedByUserId = v.UserId, CreatedByEmployeeId = v.Employee?.Id, CreatedByName = v.Name, CreatedAt = now, UpdatedAt = now,
            RetentionUntil = DocumentRules.RetentionUntil(today, type.RetentionYears),
        };
        a.Versions.Add(new AssetVersion { AssetId = a.Id, Number = 1, FileKey = key, FileName = fileName, ContentType = contentType, Size = bytes.Length,
            Note = user.IsAccessToken() ? AiCreatedNote : null, UploadedByUserId = v.UserId, UploadedByName = v.Name, UploadedAt = now });
        db.Assets.Add(a);
        await db.SaveChangesAsync(ct);
        return TypedResults.Ok(await DetailAsync(a, v, access, db, dir, ct));
    }

    private static async Task<Results<Ok<AssetDetailDto>, ValidationProblem, ProblemHttpResult>> CreateAsync(CreateAssetRequest req, ClaimsPrincipal user,
        DocumentAccess access, DocumentsDbContext db, IFileStorage files, IEmployeeDirectory dir, AssetPublisher publisher, DocClock clock, CancellationToken ct)
    {
        var viaAi = user.IsAccessToken();
        var v = await access.ViewerAsync(user, ct);
        if (await access.SpaceAsync(req.SpaceKind, req.SpaceId, ct) is not { } space) return Problems.NotFound("kho tài liệu");
        if (!await access.CanWriteAsync(v, req.SpaceKind, req.SpaceId, ct)) return Http.Forbidden();
        if (req.FolderId is { } fid && !await db.Folders.AnyAsync(f => f.Id == fid && f.SpaceKind == req.SpaceKind && f.SpaceId == req.SpaceId, ct))
            return Problems.NotFound("thư mục");
        var val = new Validation().MaxLength(req.Title?.Trim(), 300, "title", "Tiêu đề").MaxLength(req.Description, 4000, "description", "Mô tả");
        if (req.Classification is { } c0 && !Enum.IsDefined(c0)) val.Add("classification", "Mức bảo mật không hợp lệ");
        if (val.Failed) return val.Problem();
        var (t, size, err) = await ClaimTicketAsync(req.TicketId, v, viaAi, db, files, ct);
        if (err is not null) return err;

        var kind = DocumentRules.KindOf(t!.ContentType, t.FileName);
        var type = req.DocTypeId is { } tid ? await db.DocTypes.FirstOrDefaultAsync(x => x.Id == tid && x.IsActive, ct) : await DefaultTypeAsync(db, kind, ct);
        if (type is null) return new Validation().Add("docTypeId", "Loại tài liệu không tồn tại").Problem();

        var now = clock.Now;
        var today = clock.Today;
        var seq = await db.NextAsync($"asset:{today.Year}", ct);
        var title = string.IsNullOrWhiteSpace(req.Title) ? Path.GetFileNameWithoutExtension(t.FileName) : req.Title.Trim();
        var a = new Asset
        {
            Code = DocumentRules.AssetCode(space.Code, today.Year, seq),
            Title = title.Length > 300 ? title[..300] : title,
            Description = string.IsNullOrWhiteSpace(req.Description) ? null : req.Description.Trim(),
            Tags = DocumentRules.NormalizeTags(req.Tags),
            SpaceKind = req.SpaceKind, SpaceId = req.SpaceId, FolderId = req.FolderId, DocTypeId = type.Id, Kind = kind,
            Status = AssetStatus.Draft, CurrentVersion = 1, TotalSize = size, Classification = DocumentRules.ClassificationFor(t.FileName, viaAi ? Classification.Internal : req.Classification ?? Classification.Internal),
            CustodianEmployeeId = v.Employee?.Id, CustodianName = v.Employee?.FullName,
            CreatedByUserId = v.UserId, CreatedByEmployeeId = v.Employee?.Id, CreatedByName = v.Name, CreatedAt = now, UpdatedAt = now,
            RetentionUntil = DocumentRules.RetentionUntil(today, type.RetentionYears),
        };
        a.Versions.Add(new AssetVersion { AssetId = a.Id, Number = 1, FileKey = t.FileKey, FileName = t.FileName, ContentType = t.ContentType, Size = size,
            Note = viaAi ? AiCreatedNote : null, UploadedByUserId = v.UserId, UploadedByName = v.Name, UploadedAt = now });
        db.Assets.Add(a);
        db.UploadTickets.Remove(t);
        await db.SaveChangesAsync(ct);
        if (!viaAi && !await db.RequirePublishApprovalAsync(ct))
        {
            a.SubmittedByEmployeeId = v.Employee?.Id;
            a.AutoPublished = true;
            await publisher.PublishAsync(a, ct);
        }
        return TypedResults.Ok(await DetailAsync(a, v, access, db, dir, ct));
    }

    private const string AiCreatedNote = "Tạo qua trợ lý AI";

    private static async Task<DocType?> DefaultTypeAsync(DocumentsDbContext db, AssetKind kind, CancellationToken ct)
    {
        var code = kind switch { AssetKind.Image => "HA", AssetKind.Video => "VD", _ => "VB" };
        return await db.DocTypes.FirstOrDefaultAsync(x => x.Code == code && x.IsActive, ct)
               ?? await db.DocTypes.Where(x => x.IsActive).OrderBy(x => x.SortOrder).FirstOrDefaultAsync(ct);
    }

    private static async Task<Results<Ok<AssetDetailDto>, ValidationProblem, ProblemHttpResult>> UpdateAsync(Guid id, UpdateAssetRequest req,
        ClaimsPrincipal user, DocumentAccess access, DocumentsDbContext db, IEmployeeDirectory dir, DocClock clock, CancellationToken ct)
    {
        var v = await access.ViewerAsync(user, ct);
        var a = await db.Assets.Include(x => x.Versions).FirstOrDefaultAsync(x => x.Id == id && x.DeletedAt == null, ct);
        if (a is null || !DocumentAccess.CanView(v, a)) return Problems.NotFound("tài liệu");
        if (a.Status == AssetStatus.Destroyed || !await access.CanActAsync(v, a, ct))
            return Http.Forbidden("Chỉ người tạo / phụ trách tài liệu hoặc quản lý kho được sửa");
        var val = new Validation().Required(req.Title, "title", "Tiêu đề").MaxLength(req.Title?.Trim(), 300, "title", "Tiêu đề")
            .MaxLength(req.Description, 4000, "description", "Mô tả");
        if (req.FolderId is { } fid && !await db.Folders.AnyAsync(f => f.Id == fid && f.SpaceKind == a.SpaceKind && f.SpaceId == a.SpaceId, ct))
            val.Add("folderId", "Thư mục không thuộc kho này");
        if (req.DocTypeId != a.DocTypeId)
        {
            if (!DocumentRules.CanChangeType(a.Status)) val.Add("docTypeId", "Chỉ đổi loại khi tài liệu còn nháp");
            else if (await db.DocTypes.FirstOrDefaultAsync(x => x.Id == req.DocTypeId && x.IsActive, ct) is { } nt)
                a.RetentionUntil = DocumentRules.RetentionUntil(clock.DateOf(a.CreatedAt), nt.RetentionYears);
            else val.Add("docTypeId", "Loại tài liệu không tồn tại");
        }
        if (req.Classification is { } c1 && !Enum.IsDefined(c1)) val.Add("classification", "Mức bảo mật không hợp lệ");
        if (val.Failed) return val.Problem();
        a.Title = req.Title!.Trim();
        a.Description = string.IsNullOrWhiteSpace(req.Description) ? null : req.Description.Trim();
        a.Tags = DocumentRules.NormalizeTags(req.Tags);
        a.DocTypeId = req.DocTypeId;
        a.FolderId = req.FolderId;
        if (req.Classification is { } cls) a.Classification = cls;
        a.UpdatedAt = clock.Now;
        await db.SaveChangesAsync(ct);
        return TypedResults.Ok(await DetailAsync(a, v, access, db, dir, ct));
    }

    private static async Task<Results<Ok<AssetDetailDto>, ProblemHttpResult>> AddVersionAsync(Guid id, NewVersionRequest req, ClaimsPrincipal user,
        DocumentAccess access, DocumentsDbContext db, IFileStorage files, IEmployeeDirectory dir, DocClock clock, CancellationToken ct)
    {
        var v = await access.ViewerAsync(user, ct);
        var a = await db.Assets.Include(x => x.Versions).FirstOrDefaultAsync(x => x.Id == id && x.DeletedAt == null, ct);
        if (a is null || !DocumentAccess.CanView(v, a)) return Problems.NotFound("tài liệu");
        if (!DocumentRules.CanChangeFile(a.Status, a.AutoPublished)) return Problems.Conflict("Tài liệu đã gửi duyệt / ban hành qua duyệt — không thay file được");
        if (!await access.CanActAsync(v, a, ct)) return Http.Forbidden("Chỉ người tạo / phụ trách tài liệu hoặc quản lý kho được thay file");
        var (t, size, err) = await ClaimTicketAsync(req.TicketId, v, user.IsAccessToken(), db, files, ct);
        if (err is not null) return err;
        var now = clock.Now;
        var n = a.Versions.Max(x => x.Number) + 1;
        var note = req.Note?.Trim();
        db.Versions.Add(new AssetVersion { AssetId = a.Id, Number = n, FileKey = t!.FileKey, FileName = t.FileName, ContentType = t.ContentType, Size = size,
            Note = string.IsNullOrEmpty(note) ? null : note.Length > 500 ? note[..500] : note, UploadedByUserId = v.UserId, UploadedByName = v.Name, UploadedAt = now });
        a.CurrentVersion = n;
        a.Classification = DocumentRules.ClassificationFor(t.FileName, a.Classification);
        a.TotalSize += size;
        a.Kind = DocumentRules.KindOf(t.ContentType, t.FileName);
        a.UpdatedAt = now;
        db.UploadTickets.Remove(t);
        await db.SaveChangesAsync(ct);
        await db.Entry(a).Collection(x => x.Versions).LoadAsync(ct);
        return TypedResults.Ok(await DetailAsync(a, v, access, db, dir, ct));
    }

    private static async Task<Results<Ok<AssetDetailDto>, ProblemHttpResult>> GetAsync(Guid id, ClaimsPrincipal user, DocumentAccess access,
        DocumentsDbContext db, IEmployeeDirectory dir, CancellationToken ct)
    {
        var v = await access.ViewerAsync(user, ct);
        var a = await db.Assets.AsNoTracking().Include(x => x.Versions).FirstOrDefaultAsync(x => x.Id == id, ct);
        if (a is null || !await CanSeeAsync(v, a, access, dir, ct)) return Problems.NotFound("tài liệu");
        return TypedResults.Ok(await DetailAsync(a, v, access, db, dir, ct));
    }

    private static async Task<bool> CanSeeAsync(Viewer v, Asset a, DocumentAccess access, IEmployeeDirectory dir, CancellationToken ct)
    {
        if (a.DeletedAt is not null) return await access.CanActAsync(v, a, ct);
        if (DocumentAccess.CanView(v, a)) return true;
        return a.Status == AssetStatus.PendingApproval && v.Employee is { } me && (a.SubmittedByEmployeeId ?? a.CreatedByEmployeeId) is { } cid
               && (await dir.GetAsync(cid, ct))?.ManagerId == me.Id;
    }

    internal static async Task<AssetDetailDto> DetailAsync(Asset a, Viewer v, DocumentAccess access, DocumentsDbContext db, IEmployeeDirectory dir,
        CancellationToken ct)
    {
        var types = await TypeNamesAsync(db, ct);
        var space = await access.SpaceAsync(a.SpaceKind, a.SpaceId, ct);
        string? path = null;
        if (a.FolderId is { } fid)
        {
            var folders = await db.Folders.AsNoTracking().Where(f => f.SpaceKind == a.SpaceKind && f.SpaceId == a.SpaceId).ToDictionaryAsync(f => f.Id, ct);
            var parts = new List<string>();
            for (Guid? cur = fid; cur is { } c && folders.TryGetValue(c, out var f) && parts.Count < 30; cur = f.ParentId) parts.Insert(0, f.Name);
            path = string.Join(" / ", parts);
        }
        var manage = DocumentAccess.CanManage(v, a.SpaceKind, a.SpaceId);
        var owner = !manage && DocumentAccess.IsOwner(v, a) && await access.CanWriteAsync(v, a.SpaceKind, a.SpaceId, ct);
        var write = a.Status != AssetStatus.Destroyed && a.DeletedAt is null && (owner || manage);
        var can = new AssetPermissions(
            Edit: write,
            ChangeFile: write && DocumentRules.CanChangeFile(a.Status, a.AutoPublished),
            Delete: a.DeletedAt is null && DocumentRules.CanTrash(a.Status, a.AutoPublished) && (owner || manage),
            Restore: a.DeletedAt is not null && (owner || manage),
            Purge: a.DeletedAt is not null && (owner || manage),
            Submit: a.DeletedAt is null && DocumentRules.CanSubmit(a.Status) && (owner || manage) && v.Employee is not null,
            Archive: a.DeletedAt is null && DocumentRules.CanArchive(a.Status) && (owner || manage),
            Manage: manage || owner,
            HrAdmin: v.IsHr);
        var versions = a.Versions.OrderByDescending(x => x.Number)
            .Select(x => new VersionDto(x.Number, x.FileName, x.ContentType, x.Size, x.Note, x.UploadedByName, x.UploadedAt, x.FileKey is not null)).ToList();
        return new AssetDetailDto(Row(a, types), a.Description, space?.Name ?? "?", path, a.CustodianEmployeeId, a.PublishedAt, a.ApprovalRequestId,
            a.RejectReason, a.DestroyedAt, a.DestroyReason, a.DestroyedByName, a.DeletedByName, versions, can, a.AutoPublished);
    }

    private static async Task<Results<Ok<FileUrlDto>, ProblemHttpResult>> FileAsync(Guid id, int? version, bool? download, bool? present, ClaimsPrincipal user,
        HttpContext http, DocumentAccess access, DocumentsDbContext db, IFileStorage files, IEmployeeDirectory dir, DocClock clock, CancellationToken ct)
    {
        var v = await access.ViewerAsync(user, ct);
        var a = await db.Assets.AsNoTracking().Include(x => x.Versions).FirstOrDefaultAsync(x => x.Id == id, ct);
        if (a is null || !await CanSeeAsync(v, a, access, dir, ct)) return Problems.NotFound("tài liệu");
        var ver = a.Versions.FirstOrDefault(x => x.Number == (version ?? a.CurrentVersion));
        if (ver is null) return Problems.NotFound("phiên bản");
        if (ver.FileKey is null) return TypedResults.Problem("File đã bị huỷ theo hạn lưu trữ", statusCode: StatusCodes.Status410Gone);
        var kind = DocumentRules.KindOf(ver.ContentType, ver.FileName);
        if (DocumentRules.IsProtected(a.Classification))
        {
            if (user.IsAccessToken()) return Http.Forbidden("Tài liệu Hạn chế / Mật không mở qua trợ lý AI");
            if (present == true) return Http.Forbidden("Tài liệu Hạn chế / Mật không chiếu lên màn hình phòng họp");
            if (DocumentRules.CanWatermark(ver.FileName))
            {
                if (ver.Size > DocumentRules.MaxWatermarkBytes)
                    return TypedResults.Problem("PDF quá 100 MB, không đóng dấu được — liên hệ HR", statusCode: StatusCodes.Status413PayloadTooLarge);
                var wm = $"/api/documents/assets/{a.Id}/protected-file?version={ver.Number}&download={(download == true ? "true" : "false")}";
                return TypedResults.Ok(new FileUrlDto(wm, ver.FileName, ver.ContentType, kind, ver.Number, download != true, Watermarked: true));
            }
        }
        if (download != true && present != true && !user.IsAccessToken() && DocumentRules.IsHtml(ver.FileName) && ver.Size <= DocumentRules.MaxHtmlPreviewBytes)
            return TypedResults.Ok(new FileUrlDto($"/api/documents/assets/{a.Id}/html?version={ver.Number}", ver.FileName, ver.ContentType, kind, ver.Number, Inline: true));
        var asText = DocumentRules.IsTextPreview(ver.FileName);
        if (asText && download != true && present != true && !user.IsAccessToken() && ver.Size <= DocumentRules.MaxTextPreviewBytes)
            return TypedResults.Ok(new FileUrlDto($"/api/documents/assets/{a.Id}/text?version={ver.Number}", ver.FileName, ver.ContentType, kind, ver.Number, Inline: true));
        var previewable = FileTypes.IsInlineSafe(FileTypes.ContentTypeFor(ver.FileName))
                          && !(asText && present != true && !user.IsAccessToken());
        var inline = download != true && previewable;
        var ttl = present == true ? TimeSpan.FromMinutes(30) : kind is AssetKind.Video or AssetKind.Audio ? TimeSpan.FromHours(3) : TimeSpan.FromMinutes(15);
        var url = await files.GetDownloadUrlAsync(ver.FileKey, ver.FileName, inline, ttl);
        db.AccessLogs.Add(new AccessLog { AssetId = a.Id, VersionNumber = ver.Number, UserId = v.UserId, UserName = v.Name,
            Action = inline ? AccessAction.View : AccessAction.Download, At = clock.Now, Ip = http.Connection.RemoteIpAddress?.ToString() });
        await db.SaveChangesAsync(ct);
        return TypedResults.Ok(new FileUrlDto(url, ver.FileName, ver.ContentType, kind, ver.Number, inline));
    }

    private static async Task<Results<FileContentHttpResult, ProblemHttpResult>> ProtectedFileAsync(Guid id, int? version, bool? download, ClaimsPrincipal user,
        HttpContext http, DocumentAccess access, DocumentsDbContext db, IFileStorage files, IEmployeeDirectory dir, DocClock clock, ILogger<Asset> log, CancellationToken ct)
    {
        if (user.IsAccessToken()) return Http.Forbidden("Tài liệu Hạn chế / Mật không mở qua trợ lý AI");
        var v = await access.ViewerAsync(user, ct);
        var a = await db.Assets.AsNoTracking().Include(x => x.Versions).FirstOrDefaultAsync(x => x.Id == id, ct);
        if (a is null || !await CanSeeAsync(v, a, access, dir, ct)) return Problems.NotFound("tài liệu");
        var ver = a.Versions.FirstOrDefault(x => x.Number == (version ?? a.CurrentVersion));
        if (ver is null || !DocumentRules.IsProtected(a.Classification) || !DocumentRules.CanWatermark(ver.FileName)) return Problems.NotFound("phiên bản");
        if (ver.FileKey is null) return TypedResults.Problem("File đã bị huỷ theo hạn lưu trữ", statusCode: StatusCodes.Status410Gone);
        if (ver.Size > DocumentRules.MaxWatermarkBytes)
            return TypedResults.Problem("PDF quá 100 MB, không đóng dấu được — liên hệ HR", statusCode: StatusCodes.Status413PayloadTooLarge);

        using var original = await files.OpenReadAsync(ver.FileKey, ct);
        var text = DocumentRules.WatermarkText(v.Employee?.Code ?? v.Name, clock.Now, clock.Zone);
        byte[] stamped;
        try { stamped = PdfWatermark.Stamp(original.ToArray(), text); }
        catch (InvalidDataException e)
        {
            log.LogWarning("Không đóng dấu được PDF của tài liệu {Asset} phiên bản {Version}: {Error}", a.Id, ver.Number, e.InnerException?.GetType().Name);
            return TypedResults.Problem(e.Message, statusCode: StatusCodes.Status422UnprocessableEntity);
        }

        var inline = download != true;
        db.AccessLogs.Add(new AccessLog { AssetId = a.Id, VersionNumber = ver.Number, UserId = v.UserId, UserName = v.Name,
            Action = inline ? AccessAction.View : AccessAction.Download, At = clock.Now, Ip = http.Connection.RemoteIpAddress?.ToString() });
        await db.SaveChangesAsync(ct);
        return TypedResults.File(stamped, "application/pdf", inline ? null : ver.FileName);
    }

    private static async Task<Results<FileContentHttpResult, ProblemHttpResult>> HtmlAsync(Guid id, int? version, ClaimsPrincipal user,
        HttpContext http, DocumentAccess access, DocumentsDbContext db, IFileStorage files, IEmployeeDirectory dir, DocClock clock, CancellationToken ct)
    {
        if (user.IsAccessToken()) return Http.Forbidden("Bản xem HTML chỉ mở trong trình duyệt đã đăng nhập");
        var v = await access.ViewerAsync(user, ct);
        var a = await db.Assets.AsNoTracking().Include(x => x.Versions).FirstOrDefaultAsync(x => x.Id == id, ct);
        if (a is null || !await CanSeeAsync(v, a, access, dir, ct)) return Problems.NotFound("tài liệu");
        var ver = a.Versions.FirstOrDefault(x => x.Number == (version ?? a.CurrentVersion));
        if (ver is null || !DocumentRules.IsHtml(ver.FileName)) return Problems.NotFound("phiên bản");
        if (ver.FileKey is null) return TypedResults.Problem("File đã bị huỷ theo hạn lưu trữ", statusCode: StatusCodes.Status410Gone);
        if (ver.Size > DocumentRules.MaxHtmlPreviewBytes)
            return TypedResults.Problem("HTML quá 20 MB, không xem trước được — bấm Tải về", statusCode: StatusCodes.Status413PayloadTooLarge);

        await using var src = await files.OpenReadAsync(ver.FileKey, ct);
        var html = System.Text.Encoding.UTF8.GetBytes(HtmlPreview.Decode(src.ToArray()));
        var h = http.Response.Headers;
        h.ContentSecurityPolicy = DocumentRules.HtmlPreviewCsp;
        h.XContentTypeOptions = "nosniff";
        h.CacheControl = "private, no-store";
        h["Referrer-Policy"] = "no-referrer";
        db.AccessLogs.Add(new AccessLog { AssetId = a.Id, VersionNumber = ver.Number, UserId = v.UserId, UserName = v.Name,
            Action = AccessAction.View, At = clock.Now, Ip = http.Connection.RemoteIpAddress?.ToString() });
        await db.SaveChangesAsync(ct);
        return TypedResults.File(html, "text/html; charset=utf-8");
    }

    private static async Task<Results<FileContentHttpResult, ProblemHttpResult>> TextAsync(Guid id, int? version, ClaimsPrincipal user,
        HttpContext http, DocumentAccess access, DocumentsDbContext db, IFileStorage files, IEmployeeDirectory dir, DocClock clock, CancellationToken ct)
    {
        if (user.IsAccessToken()) return Http.Forbidden("Bản xem chữ chỉ mở trong trình duyệt đã đăng nhập");
        var v = await access.ViewerAsync(user, ct);
        var a = await db.Assets.AsNoTracking().Include(x => x.Versions).FirstOrDefaultAsync(x => x.Id == id, ct);
        if (a is null || !await CanSeeAsync(v, a, access, dir, ct)) return Problems.NotFound("tài liệu");
        var ver = a.Versions.FirstOrDefault(x => x.Number == (version ?? a.CurrentVersion));
        if (ver is null || !DocumentRules.IsTextPreview(ver.FileName)) return Problems.NotFound("phiên bản");
        if (ver.FileKey is null) return TypedResults.Problem("File đã bị huỷ theo hạn lưu trữ", statusCode: StatusCodes.Status410Gone);
        if (ver.Size > DocumentRules.MaxTextPreviewBytes)
            return TypedResults.Problem("File chữ quá 2 MB, không xem trước được — bấm Tải về", statusCode: StatusCodes.Status413PayloadTooLarge);

        await using var src = await files.OpenReadAsync(ver.FileKey, ct);
        using var reader = new StreamReader(src, System.Text.Encoding.UTF8, detectEncodingFromByteOrderMarks: true);
        var text = System.Text.Encoding.UTF8.GetBytes(await reader.ReadToEndAsync(ct));
        var h = http.Response.Headers;
        h.XContentTypeOptions = "nosniff";
        h.CacheControl = "private, no-store";
        db.AccessLogs.Add(new AccessLog { AssetId = a.Id, VersionNumber = ver.Number, UserId = v.UserId, UserName = v.Name,
            Action = AccessAction.View, At = clock.Now, Ip = http.Connection.RemoteIpAddress?.ToString() });
        await db.SaveChangesAsync(ct);
        return TypedResults.File(text, "text/plain; charset=utf-8");
    }

    private static async Task<Results<Ok<PagedResult<AccessLogDto>>, ProblemHttpResult>> AccessLogAsync(Guid id, int? page, int? pageSize, ClaimsPrincipal user,
        DocumentAccess access, DocumentsDbContext db, CancellationToken ct)
    {
        var v = await access.ViewerAsync(user, ct);
        var a = await db.Assets.AsNoTracking().FirstOrDefaultAsync(x => x.Id == id, ct);
        if (a is null) return Problems.NotFound("tài liệu");
        if (!await access.CanActAsync(v, a, ct)) return Http.Forbidden("Chỉ người phụ trách / quản lý kho xem được nhật ký");
        var paged = await db.AccessLogs.AsNoTracking().Where(x => x.AssetId == id).OrderByDescending(x => x.At).ThenByDescending(x => x.Id)
            .ToPagedAsync(page ?? 1, pageSize, ct);
        return TypedResults.Ok(paged.Map(x => new AccessLogDto(x.At, x.UserName, x.Action, x.VersionNumber, x.Ip)));
    }

    private static async Task<Results<NoContent, ProblemHttpResult>> TrashAsync(Guid id, ClaimsPrincipal user, DocumentAccess access,
        DocumentsDbContext db, DocClock clock, CancellationToken ct)
    {
        var v = await access.ViewerAsync(user, ct);
        var a = await db.Assets.FirstOrDefaultAsync(x => x.Id == id && x.DeletedAt == null, ct);
        if (a is null || !DocumentAccess.CanView(v, a)) return Problems.NotFound("tài liệu");
        if (!DocumentRules.CanTrash(a.Status, a.AutoPublished))
            return Problems.Conflict("Chỉ xoá được tài liệu nháp / ban hành tự động — tài liệu ban hành qua duyệt chỉ lưu trữ hoặc huỷ theo hạn");
        if (!await access.CanActAsync(v, a, ct)) return Http.Forbidden("Chỉ người phụ trách / quản lý kho được xoá");
        a.DeletedAt = clock.Now;
        a.DeletedByName = v.Name;
        await db.SaveChangesAsync(ct);
        return TypedResults.NoContent();
    }

    private static async Task<Results<NoContent, ProblemHttpResult>> RestoreAsync(Guid id, ClaimsPrincipal user, DocumentAccess access,
        DocumentsDbContext db, DocClock clock, CancellationToken ct)
    {
        var v = await access.ViewerAsync(user, ct);
        var a = await db.Assets.FirstOrDefaultAsync(x => x.Id == id && x.DeletedAt != null, ct);
        if (a is null) return Problems.NotFound("tài liệu trong thùng rác");
        if (!await access.CanActAsync(v, a, ct)) return Http.Forbidden("Chỉ người phụ trách / quản lý kho được khôi phục");
        a.DeletedAt = null;
        a.DeletedByName = null;
        a.UpdatedAt = clock.Now;
        await db.SaveChangesAsync(ct);
        return TypedResults.NoContent();
    }

    private static async Task<Results<NoContent, ProblemHttpResult>> PurgeAsync(Guid id, ClaimsPrincipal user, DocumentAccess access,
        DocumentsDbContext db, IFileStorage files, CancellationToken ct)
    {
        var v = await access.ViewerAsync(user, ct);
        var a = await db.Assets.Include(x => x.Versions).FirstOrDefaultAsync(x => x.Id == id && x.DeletedAt != null, ct);
        if (a is null) return Problems.NotFound("tài liệu trong thùng rác");
        if (!await access.CanActAsync(v, a, ct)) return Http.Forbidden("Chỉ người phụ trách / quản lý kho được xoá hẳn");
        foreach (var ver in a.Versions.Where(x => x.FileKey is not null)) await files.DeleteAsync(ver.FileKey!, ct);
        db.Assets.Remove(a);
        await db.SaveChangesAsync(ct);
        return TypedResults.NoContent();
    }

    private static async Task<Ok<PagedResult<AssetRowDto>>> TrashListAsync(int? page, int? pageSize, ClaimsPrincipal user, DocumentAccess access,
        DocumentsDbContext db, CancellationToken ct)
    {
        var v = await access.ViewerAsync(user, ct);
        var q = db.Assets.AsNoTracking().Include(a => a.Versions).Where(a => a.DeletedAt != null);
        if (!v.IsHr)
        {
            var me = v.Employee?.Id;
            var managedDepts = v.ManagedDepartments.Select(d => (Guid?)d).ToList();
            var managedProjects = v.Projects.Where(p => p.Value == ProjectRole.Manager).Select(p => (Guid?)p.Key).ToList();
            q = q.Where(a => a.CreatedByUserId == v.UserId || (me != null && a.CustodianEmployeeId == me)
                             || (a.SpaceKind == SpaceKind.Department && managedDepts.Contains(a.SpaceId))
                             || (a.SpaceKind == SpaceKind.Project && managedProjects.Contains(a.SpaceId)));
        }
        var paged = await q.OrderByDescending(a => a.DeletedAt).ThenByDescending(a => a.Id).ToPagedAsync(page ?? 1, pageSize, ct);
        var types = await TypeNamesAsync(db, ct);
        return TypedResults.Ok(paged.Map(a => Row(a, types)));
    }

    private static async Task<Ok<List<AssetRowDto>>> RecentAsync(int? days, int? take, ClaimsPrincipal user, DocumentAccess access,
        DocumentsDbContext db, DocClock clock, CancellationToken ct)
    {
        var v = await access.ViewerAsync(user, ct);
        var since = clock.Now.AddDays(-Math.Clamp(days ?? 60, 1, 365));
        var q = db.Assets.AsNoTracking().Include(a => a.Versions)
            .Where(a => a.DeletedAt == null && a.Status == AssetStatus.Published && a.PublishedAt >= since);
        if (!v.IsHr)
        {
            var depts = v.Departments.Select(d => (Guid?)d).ToList();
            var projects = v.Projects.Keys.Select(p => (Guid?)p).ToList();
            q = q.Where(a => a.Classification == Classification.Internal && (a.SpaceKind == SpaceKind.Company
                             || (a.SpaceKind == SpaceKind.Department && depts.Contains(a.SpaceId))
                             || (a.SpaceKind == SpaceKind.Project && projects.Contains(a.SpaceId))));
        }
        var rows = await q.OrderByDescending(a => a.PublishedAt).ThenByDescending(a => a.Id).Take(Math.Clamp(take ?? 20, 1, 50)).ToListAsync(ct);
        var types = await TypeNamesAsync(db, ct);
        return TypedResults.Ok(rows.Select(a => Row(a, types)).ToList());
    }

    private static async Task<Results<Ok<ApproversDto>, ProblemHttpResult>> ApproversAsync(Guid id, ClaimsPrincipal user, DocumentAccess access,
        DocumentsDbContext db, IEmployeeDirectory dir, IAccountService accounts, CancellationToken ct)
    {
        var v = await access.ViewerAsync(user, ct);
        var a = await db.Assets.AsNoTracking().FirstOrDefaultAsync(x => x.Id == id, ct);
        if (a is null || !await CanSeeAsync(v, a, access, dir, ct)) return Problems.NotFound("tài liệu");
        var pending = a.Status == AssetStatus.PendingApproval;
        if (!pending && a.Status != AssetStatus.Draft)
            return TypedResults.Ok(new ApproversDto("None", false, null, "Tài liệu không ở trạng thái nháp nên không gửi duyệt.", []));
        var requester = pending
            ? (a.SubmittedByEmployeeId ?? a.CreatedByEmployeeId) is { } rid ? await dir.GetAsync(rid, ct) : null
            : v.Employee;
        if (requester is null)
            return TypedResults.Ok(new ApproversDto("None", pending, null,
                pending ? "Không xác định được người gửi." : "Tài khoản của bạn chưa gắn hồ sơ nhân viên nên chưa gửi duyệt được — liên hệ HR.", []));

        if (!pending && !user.IsAccessToken() && !await db.RequirePublishApprovalAsync(ct))
            return TypedResults.Ok(new ApproversDto("Self", false, requester.FullName,
                "Công ty không bắt buộc duyệt tài liệu — bấm \"Ban hành ngay\" là tài liệu có số hiệu luôn.", []));
        if (!pending && await dir.GetPositionAsync(requester.Id, ct) is { SelfPublishDocuments: true } pos)
            return TypedResults.Ok(new ApproversDto("Self", false, requester.FullName,
                $"Chức vụ {pos.Name} được tự ban hành — bấm \"Ban hành ngay\" là tài liệu có số hiệu luôn, không cần ai duyệt.", []));
        if (requester.ManagerId is { } mid && await dir.GetAsync(mid, ct) is { IsActive: true } m && m.Id != requester.Id)
        {
            var email = m.UserId is { } mu ? (await accounts.GetAsync(mu, ct))?.Email : null;
            return TypedResults.Ok(new ApproversDto("Manager", pending, requester.FullName,
                $"Quản lý trực tiếp của {requester.FullName} duyệt (admin cũng duyệt thay được).",
                [new ApproverDto(m.FullName, email, $"Quản lý trực tiếp{(m.DepartmentName is { } d ? $" · {d}" : "")}")]));
        }
        var hr = (await accounts.ListByRoleAsync(Roles.Hr, ct)).Where(x => x.IsActive && x.Id != requester.UserId).ToList();
        var role = "HR";
        if (hr.Count == 0)
        {
            hr = (await accounts.ListByRoleAsync(Roles.Admin, ct)).Where(x => x.IsActive && x.Id != requester.UserId).ToList();
            role = "Quản trị (admin)";
        }
        var why = requester.ManagerId is null ? "chưa có quản lý trực tiếp" : "quản lý trực tiếp đã nghỉ việc";
        return TypedResults.Ok(new ApproversDto("Hr", pending, requester.FullName,
            $"{requester.FullName} {why} nên một người bất kỳ dưới đây duyệt. Muốn quản lý duyệt: HR gán \"Quản lý trực tiếp\" trong hồ sơ.",
            [.. hr.OrderBy(x => x.FullName).Select(x => new ApproverDto(x.FullName is { Length: > 0 } n ? n : x.UserName, x.Email, role))]));
    }

    private static async Task<Results<Ok<AssetDetailDto>, ProblemHttpResult>> SubmitAsync(Guid id, ClaimsPrincipal user, DocumentAccess access,
        DocumentsDbContext db, IApprovalService approvals, IEmployeeDirectory dir, AssetPublisher publisher, DocClock clock, CancellationToken ct)
    {
        var v = await access.ViewerAsync(user, ct);
        var a = await db.Assets.Include(x => x.Versions).FirstOrDefaultAsync(x => x.Id == id && x.DeletedAt == null, ct);
        if (a is null || !DocumentAccess.CanView(v, a)) return Problems.NotFound("tài liệu");
        if (!DocumentRules.CanSubmit(a.Status)) return Problems.Conflict("Chỉ gửi duyệt được tài liệu nháp");
        if (!await access.CanActAsync(v, a, ct)) return Http.Forbidden("Chỉ người phụ trách / quản lý kho được gửi duyệt");
        if (v.Employee is not { } me) return Http.NoProfile();
        if (!user.IsAccessToken() && !await db.RequirePublishApprovalAsync(ct))
        {
            a.SubmittedByEmployeeId = me.Id;
            a.AutoPublished = true;
            await publisher.PublishAsync(a, ct);
            return TypedResults.Ok(await DetailAsync(a, v, access, db, dir, ct));
        }
        if (!user.IsAccessToken() && (await dir.GetPositionAsync(me.Id, ct))?.SelfPublishDocuments == true)
        {
            a.SubmittedByEmployeeId = me.Id;
            await publisher.PublishAsync(a, ct);
            return TypedResults.Ok(await DetailAsync(a, v, access, db, dir, ct));
        }
        var types = await TypeNamesAsync(db, ct);
        var space = await access.SpaceAsync(a.SpaceKind, a.SpaceId, ct);
        var cur = a.Versions.First(x => x.Number == a.CurrentVersion);
        a.Status = AssetStatus.PendingApproval;
        a.SubmittedByEmployeeId = me.Id;
        a.RejectReason = null;
        a.UpdatedAt = clock.Now;
        await db.SaveChangesAsync(ct);
        try
        {
            a.ApprovalRequestId = await approvals.SubmitAsync(new ApprovalSubmission(ApprovalTypes.DocumentPublish, a.Id, me.Id,
                $"Ban hành tài liệu: {a.Title}",
                $"{a.Code} · {types.GetValueOrDefault(a.DocTypeId, "?")} · kho {space?.Name}\n{cur.FileName} (phiên bản {cur.Number})",
                [ApprovalStepKind.Manager]), ct);
        }
        catch
        {
            a.Status = AssetStatus.Draft;
            await db.SaveChangesAsync(CancellationToken.None);
            throw;
        }
        await db.SaveChangesAsync(ct);
        return TypedResults.Ok(await DetailAsync(a, v, access, db, dir, ct));
    }

    private static async Task<Results<Ok<AssetDetailDto>, ProblemHttpResult>> ArchiveAsync(Guid id, ClaimsPrincipal user, DocumentAccess access,
        DocumentsDbContext db, IEmployeeDirectory dir, DocClock clock, CancellationToken ct)
    {
        var v = await access.ViewerAsync(user, ct);
        var a = await db.Assets.Include(x => x.Versions).FirstOrDefaultAsync(x => x.Id == id && x.DeletedAt == null, ct);
        if (a is null || !DocumentAccess.CanView(v, a)) return Problems.NotFound("tài liệu");
        if (!DocumentRules.CanArchive(a.Status)) return Problems.Conflict("Chỉ lưu trữ được tài liệu đã ban hành");
        if (!await access.CanActAsync(v, a, ct)) return Http.Forbidden("Chỉ người phụ trách / quản lý kho được lưu trữ");
        a.Status = AssetStatus.Archived;
        a.UpdatedAt = clock.Now;
        await db.SaveChangesAsync(ct);
        return TypedResults.Ok(await DetailAsync(a, v, access, db, dir, ct));
    }

    private static async Task<Results<Ok<AssetDetailDto>, ValidationProblem, ProblemHttpResult>> CustodianAsync(Guid id, CustodianRequest req,
        ClaimsPrincipal user, DocumentAccess access, DocumentsDbContext db, IEmployeeDirectory dir, DocClock clock, CancellationToken ct)
    {
        var v = await access.ViewerAsync(user, ct);
        var a = await db.Assets.Include(x => x.Versions).FirstOrDefaultAsync(x => x.Id == id && x.DeletedAt == null, ct);
        if (a is null || !DocumentAccess.CanView(v, a)) return Problems.NotFound("tài liệu");
        if (!await access.CanActAsync(v, a, ct)) return Http.Forbidden("Chỉ người phụ trách / quản lý kho được đổi người phụ trách");
        if (await dir.GetAsync(req.EmployeeId, ct) is not { IsActive: true } e) return new Validation().Add("employeeId", "Nhân viên không tồn tại hoặc đã nghỉ việc").Problem();
        a.CustodianEmployeeId = e.Id;
        a.CustodianName = e.FullName;
        a.UpdatedAt = clock.Now;
        await db.SaveChangesAsync(ct);
        return TypedResults.Ok(await DetailAsync(a, v, access, db, dir, ct));
    }
}
