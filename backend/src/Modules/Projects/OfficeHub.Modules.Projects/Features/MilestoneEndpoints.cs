using System.Security.Claims;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.AspNetCore.Routing;
using Microsoft.EntityFrameworkCore;
using OfficeHub.BuildingBlocks.Http;
using OfficeHub.BuildingBlocks.Storage;
using OfficeHub.Modules.Projects.Domain;
using OfficeHub.Modules.Projects.Infrastructure;
using OfficeHub.Modules.Sales.Contracts;

namespace OfficeHub.Modules.Projects.Features;

public sealed record MilestoneDto(Guid Id, int Order, string Title, DateOnly? DueOn, MilestoneStatus Status, Guid? InstallmentId, string? InstallmentTitle,
    DateOnly? InstallmentDueOn, DateOnly? AcceptedOn, string? AcceptedByName, string? Note, int TasksOpen, int TasksDone, List<MilestoneAttachmentDto> Attachments);
public sealed record UpsertMilestone(string Title, DateOnly? DueOn = null, Guid? InstallmentId = null, string? Note = null);
/// <param name="Force">true = vẫn nghiệm thu khi mốc còn việc chưa xong (TEST-276); false mà còn việc mở → 409 kèm openTasks + tasks.</param>
/// <param name="UploadIds">Vé tải lên biên bản / ảnh (<c>POST /milestones/{mid}/uploads</c>) gắn ngay khi nghiệm thu (TEST-277); không bắt buộc.</param>
public sealed record AcceptMilestone(DateOnly AcceptedOn, string? Note = null, bool Force = false, List<Guid>? UploadIds = null);
public sealed record MilestoneOpenTaskDto(string Code, string Title);

/// <summary>Mốc nghiệm thu. Gắn đợt thu của một trong các hợp đồng bán của dự án; nghiệm thu → đợt thu đến hạn (module Sales báo kế toán + người phụ trách HĐ).</summary>
internal static class MilestoneEndpoints
{
    public static void Map(RouteGroupBuilder g)
    {
        g.MapPost("/{id:guid}/milestones", CreateAsync);
        g.MapPut("/milestones/{mid:guid}", UpdateAsync);
        g.MapDelete("/milestones/{mid:guid}", DeleteAsync);
        g.MapPost("/milestones/{mid:guid}/accept", AcceptAsync);
    }

    internal static async Task<List<MilestoneDto>> ListForAsync(Project p, ProjectsDbContext db, ISalesContractsLookup sales, IFileStorage files, CancellationToken ct)
    {
        var rows = await db.Milestones.AsNoTracking().Where(m => m.ProjectId == p.Id).OrderBy(m => m.Order).ToListAsync(ct);
        var atts = await MilestoneFileEndpoints.ListAsync(rows.Select(m => m.Id).ToList(), db, files, ct);
        var inst = (await ProjectEndpoints.InstallmentsOfAsync(db, sales, p.Id, ct)).ToDictionary(i => i.Id);
        var tasks = await db.Tasks.AsNoTracking().Where(t => t.ProjectId == p.Id && t.MilestoneId != null).Select(t => new { t.MilestoneId, Done = t.CompletedAt != null }).ToListAsync(ct);
        return rows.Select(m =>
        {
            var i = m.InstallmentId is { } iid ? inst.GetValueOrDefault(iid) : null;
            return new MilestoneDto(m.Id, m.Order, m.Title, m.DueOn, m.Status, m.InstallmentId, i?.Title, i?.DueOn, m.AcceptedOn, m.AcceptedByName, m.Note,
                tasks.Count(t => t.MilestoneId == m.Id && !t.Done), tasks.Count(t => t.MilestoneId == m.Id && t.Done), atts.GetValueOrDefault(m.Id) ?? []);
        }).ToList();
    }

    private static async Task<Validation> ValidateAsync(UpsertMilestone r, Project p, Guid? selfId, ProjectsDbContext db, ISalesContractsLookup sales, CancellationToken ct)
    {
        var v = new Validation().Required(r.Title, "title", "Tên mốc").MaxLength(r.Title, 200, "title", "Tên mốc").MaxLength(r.Note, 1000, "note", "Ghi chú");
        if (r.InstallmentId is { } iid)
        {
            var all = await ProjectEndpoints.InstallmentsOfAsync(db, sales, p.Id, ct);
            if (all.Count == 0 && !await db.ProjectContracts.AnyAsync(x => x.ProjectId == p.Id, ct)) v.Add("installmentId", "Dự án chưa gắn hợp đồng bán");
            else
            {
                var inst = all.FirstOrDefault(i => i.Id == iid);
                if (inst is null) v.Add("installmentId", "Đợt thu không thuộc hợp đồng của dự án");
                else if (inst.Cancelled) v.Add("installmentId", "Đợt thu đã huỷ");
                else if (await db.Milestones.AnyAsync(m => m.InstallmentId == iid && m.Id != selfId, ct)) v.Add("installmentId", "Đợt thu đã gắn với mốc khác");
            }
        }
        return v;
    }

    private static async Task<(Milestone? M, Project? P)> LoadAsync(Guid mid, ProjectsDbContext db, CancellationToken ct)
    {
        var m = await db.Milestones.FirstOrDefaultAsync(x => x.Id == mid, ct);
        return m is null ? (null, null) : (m, await db.Projects.FirstOrDefaultAsync(p => p.Id == m.ProjectId, ct));
    }

    private static async Task<Results<Created<Guid>, NotFound, ValidationProblem, ProblemHttpResult>> CreateAsync(Guid id, UpsertMilestone r, ClaimsPrincipal user,
        ProjectsDbContext db, ProjectAccess access, ISalesContractsLookup sales, CancellationToken ct)
    {
        var v = await access.ViewerAsync(user, ct);
        var p = await db.Projects.FirstOrDefaultAsync(x => x.Id == id, ct);
        if (p is null || !v.CanSee(id)) return TypedResults.NotFound();
        if (!v.CanManage(id)) return ProjectEndpoints.Forbidden("Chỉ quản lý dự án hoặc HR được sửa mốc");
        if (p.Status != ProjectStatus.Active) return Problems.Conflict("Dự án đã đóng");
        var val = await ValidateAsync(r, p, null, db, sales, ct);
        if (val.Failed) return val.Problem();
        var order = (await db.Milestones.Where(m => m.ProjectId == id).MaxAsync(m => (int?)m.Order, ct) ?? 0) + 1;
        var m = new Milestone { ProjectId = id, Order = order, Title = r.Title.Trim(), DueOn = r.DueOn, InstallmentId = r.InstallmentId, Note = ProjectEndpoints.Clean(r.Note) };
        db.Milestones.Add(m);
        await db.SaveChangesAsync(ct);
        return TypedResults.Created($"/api/projects/milestones/{m.Id}", m.Id);
    }

    private static async Task<Results<NoContent, NotFound, ValidationProblem, ProblemHttpResult>> UpdateAsync(Guid mid, UpsertMilestone r, ClaimsPrincipal user,
        ProjectsDbContext db, ProjectAccess access, ISalesContractsLookup sales, CancellationToken ct)
    {
        var v = await access.ViewerAsync(user, ct);
        var (m, p) = await LoadAsync(mid, db, ct);
        if (m is null || p is null || !v.CanSee(p.Id)) return TypedResults.NotFound();
        if (!v.CanManage(p.Id)) return ProjectEndpoints.Forbidden("Chỉ quản lý dự án hoặc HR được sửa mốc");
        if (p.Status != ProjectStatus.Active) return Problems.Conflict("Dự án đã đóng"); // TEST-249
        if (m.Status == MilestoneStatus.Accepted && r.InstallmentId != m.InstallmentId) return Problems.Conflict("Mốc đã nghiệm thu, không đổi đợt thu");
        var val = await ValidateAsync(r, p, mid, db, sales, ct);
        if (val.Failed) return val.Problem();
        m.Title = r.Title.Trim(); m.DueOn = r.DueOn; m.InstallmentId = r.InstallmentId; m.Note = ProjectEndpoints.Clean(r.Note);
        await db.SaveChangesAsync(ct);
        return TypedResults.NoContent();
    }

    private static async Task<Results<NoContent, NotFound, ProblemHttpResult>> DeleteAsync(Guid mid, ClaimsPrincipal user, ProjectsDbContext db, ProjectAccess access,
        IFileStorage files, CancellationToken ct)
    {
        var v = await access.ViewerAsync(user, ct);
        var (m, p) = await LoadAsync(mid, db, ct);
        if (m is null || p is null || !v.CanSee(p.Id)) return TypedResults.NotFound();
        if (!v.CanManage(p.Id)) return ProjectEndpoints.Forbidden("Chỉ quản lý dự án hoặc HR được xoá mốc");
        if (p.Status != ProjectStatus.Active) return Problems.Conflict("Dự án đã đóng"); // TEST-249
        if (m.Status == MilestoneStatus.Accepted) return Problems.Conflict("Mốc đã nghiệm thu, không xoá được");
        // TEST-277: tệp đã gắn (dòng xoá theo cascade) + vé đang treo của mốc → xoá file S3 sau khi xoá DB (vé: cả key tạm)
        var keys = await db.MilestoneAttachments.Where(a => a.MilestoneId == mid).Select(a => a.FileKey).ToListAsync(ct);
        var tickets = await db.MilestoneUploadTickets.Where(x => x.MilestoneId == mid).ToListAsync(ct);
        db.MilestoneUploadTickets.RemoveRange(tickets);
        db.Milestones.Remove(m); // việc gắn mốc → MilestoneId = null (FK SetNull)
        await db.SaveChangesAsync(ct);
        await CommentFileEndpoints.DeleteFilesAsync(files,
            keys.Concat(tickets.SelectMany(x => new[] { x.FileKey, S3FileStorage.StagingPrefix + x.FileKey })), ct);
        return TypedResults.NoContent();
    }

    private static async Task<Results<NoContent, NotFound, ValidationProblem, ProblemHttpResult>> AcceptAsync(Guid mid, AcceptMilestone r, ClaimsPrincipal user,
        ProjectsDbContext db, ProjectAccess access, ISalesContractsLookup sales, IFileStorage files, ProjectClock clock, CancellationToken ct)
    {
        var v = await access.ViewerAsync(user, ct);
        var (m, p) = await LoadAsync(mid, db, ct);
        if (m is null || p is null || !v.CanSee(p.Id)) return TypedResults.NotFound();
        if (!v.CanManage(p.Id)) return ProjectEndpoints.Forbidden("Chỉ quản lý dự án hoặc HR được nghiệm thu");
        if (p.Status != ProjectStatus.Active) return Problems.Conflict("Dự án đã đóng"); // TEST-249
        if (m.Status == MilestoneStatus.Accepted) return Problems.Conflict("Mốc đã nghiệm thu");
        if (r.AcceptedOn > clock.Today) return new Validation().Add("acceptedOn", "Ngày nghiệm thu không ở tương lai").Problem();
        var open = db.Tasks.Where(t => t.MilestoneId == m.Id && t.CompletedAt == null);
        var openCount = await open.CountAsync(ct);
        if (MilestoneRules.OpenTasksBlock(openCount, r.Force))
        {
            var list = await open.OrderBy(t => t.Number).Take(MilestoneRules.MaxListedTasks).Select(t => new { t.Number, t.Title }).ToListAsync(ct);
            return TypedResults.Problem(MilestoneRules.OpenTasksMessage(openCount), statusCode: StatusCodes.Status409Conflict, extensions: new Dictionary<string, object?>
            {
                ["openTasks"] = openCount,
                ["tasks"] = list.Select(t => new MilestoneOpenTaskDto(EffortRules.TaskCode(p.Code, t.Number), t.Title)).ToList(),
            });
        }
        // TEST-277: gắn biên bản / ảnh trong cùng lần nghiệm thu — tệp lỗi thì chưa nghiệm thu
        var uploadIds = (r.UploadIds ?? []).Where(u => u != Guid.Empty).Distinct().ToList();
        var (invalid, notReady) = await MilestoneFileEndpoints.AttachTicketsAsync(m.Id, uploadIds, v, db, files, clock.Now, ct);
        if (invalid is not null) return invalid;
        if (notReady is not null) return notReady;
        m.Status = MilestoneStatus.Accepted;
        m.AcceptedOn = r.AcceptedOn;
        m.AcceptedByName = v.Name;
        if (MilestoneRules.AcceptNote(ProjectEndpoints.Clean(r.Note) ?? (openCount > 0 ? m.Note : null), openCount) is { } note) m.Note = note;
        await db.SaveChangesAsync(ct);
        if (m.InstallmentId is { } iid)
            await sales.MarkAcceptedAsync(iid, r.AcceptedOn, m.Title, $"{p.Code} · {p.Name}",
                await db.MilestoneAttachments.CountAsync(a => a.MilestoneId == m.Id, ct), ct);
        return TypedResults.NoContent();
    }
}
