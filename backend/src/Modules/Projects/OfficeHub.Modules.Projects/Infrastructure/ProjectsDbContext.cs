using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Design;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;
using OfficeHub.BuildingBlocks.Http;
using OfficeHub.Modules.Documents.Contracts;
using OfficeHub.Modules.Projects.Contracts;
using OfficeHub.Modules.Projects.Domain;

namespace OfficeHub.Modules.Projects.Infrastructure;

public sealed class ProjectsDbContext(DbContextOptions<ProjectsDbContext> options) : DbContext(options)
{
    public const string Schema = "projects";
    public DbSet<Project> Projects => Set<Project>();
    public DbSet<ProjectMember> Members => Set<ProjectMember>();
    public DbSet<ProjectDepartment> ProjectDepartments => Set<ProjectDepartment>();
    public DbSet<Allocation> Allocations => Set<Allocation>();
    public DbSet<ProjectContract> ProjectContracts => Set<ProjectContract>();
    public DbSet<AllocationFreeze> Freezes => Set<AllocationFreeze>();
    public DbSet<ChangeRequest> ChangeRequests => Set<ChangeRequest>();
    public DbSet<Milestone> Milestones => Set<Milestone>();
    public DbSet<TaskColumn> Columns => Set<TaskColumn>();
    public DbSet<TaskItem> Tasks => Set<TaskItem>();
    public DbSet<TaskComment> Comments => Set<TaskComment>();
    public DbSet<CommentAttachment> CommentAttachments => Set<CommentAttachment>();
    public DbSet<CommentUploadTicket> CommentUploadTickets => Set<CommentUploadTicket>();
    public DbSet<MilestoneAttachment> MilestoneAttachments => Set<MilestoneAttachment>();
    public DbSet<MilestoneUploadTicket> MilestoneUploadTickets => Set<MilestoneUploadTicket>();
    public DbSet<CommentUploadLink> CommentUploadLinks => Set<CommentUploadLink>();
    public DbSet<TaskActivity> Activities => Set<TaskActivity>();
    public DbSet<TaskDependency> Dependencies => Set<TaskDependency>();
    public DbSet<TaskFollower> Followers => Set<TaskFollower>();
    public DbSet<AgentSettings> AgentSettings => Set<AgentSettings>();
    public DbSet<WikiPage> WikiPages => Set<WikiPage>();
    public DbSet<WikiPageVersion> WikiPageVersions => Set<WikiPageVersion>();
    public DbSet<WikiViewPref> WikiViewPrefs => Set<WikiViewPref>();
    public DbSet<ProjectRecent> Recents => Set<ProjectRecent>();
    public DbSet<WikiShareLink> WikiShareLinks => Set<WikiShareLink>();
    public DbSet<WikiSharePage> WikiSharePages => Set<WikiSharePage>();
    public DbSet<WikiShareView> WikiShareViews => Set<WikiShareView>();

    /// <summary>Giới hạn đội agent đang áp dụng (đọc mỗi lần: chỉ request qua token AI cần, truy vấn theo khoá chính).</summary>
    public async Task<AgentLimits> AgentLimitsAsync(CancellationToken ct) =>
        await AgentSettings.AsNoTracking().Where(x => x.Id == Domain.AgentSettings.SingletonId)
            .Select(x => new AgentLimits(x.MaxBotTasksPerDay, x.MaxBotStreak)).FirstOrDefaultAsync(ct) ?? AgentLimits.Default;

    /// <summary>Sự kiện lịch sử + bình luận của các việc cho luật <see cref="BotWaitRules"/> (TEST-119 / TEST-157) — 2 truy vấn cho cả lô, không N+1.
    /// Dùng chung bởi <c>/internal/bot-waiting</c> (văn phòng 3D) và <c>/tasks/mine</c> (<c>awaitingHuman</c>).</summary>
    public async Task<ILookup<Guid, WaitEvent>> WaitEventsAsync(IReadOnlyCollection<Guid> taskIds, CancellationToken ct)
    {
        var acts = await Activities.AsNoTracking().Where(a => taskIds.Contains(a.TaskId))
            .Select(a => new { a.TaskId, a.At, a.ByBot, a.ActorEmployeeId, a.Kind }).ToListAsync(ct);
        var comments = await Comments.AsNoTracking().Where(c => taskIds.Contains(c.TaskId))
            .Select(c => new { c.TaskId, c.CreatedAt, c.ByBot, c.AuthorEmployeeId }).ToListAsync(ct);
        return acts.Select(a => (a.TaskId, Event: new WaitEvent(a.At, a.ByBot, a.ActorEmployeeId, BotWaitRules.Counts(a.Kind))))
            .Concat(comments.Select(c => (c.TaskId, Event: new WaitEvent(c.CreatedAt, c.ByBot, c.AuthorEmployeeId, true))))
            .ToLookup(x => x.TaskId, x => x.Event);
    }

    /// <summary>
    /// TEST-199: cột "đủ" (<see cref="DependencyRules.ReadyColumnIds"/>) không phải cột hoàn thành, của mọi dự án có cột bật "Việc sau được bắt đầu từ cột này".
    /// Việc trước "đủ" ⇔ <c>CompletedAt != null</c> hoặc <c>ColumnId</c> nằm trong danh sách này — dùng trong truy vấn đếm việc còn chờ (không N+1).
    /// Không dự án nào bật cờ → rỗng (như trước: chỉ việc đã xong mới đủ).
    /// <paramref name="projectIds"/> (TEST-240): chỉ xét các dự án này — việc phụ thuộc luôn cùng dự án nên đủ cho danh sách / chi tiết việc; null = mọi dự án.
    /// </summary>
    public async Task<List<Guid>> UnblockingColumnIdsAsync(CancellationToken ct, IReadOnlyCollection<Guid>? projectIds = null)
    {
        var columns = Columns.AsNoTracking();
        if (projectIds is not null) columns = columns.Where(c => projectIds.Contains(c.ProjectId));
        var cols = await (from c in columns
                          join p in Projects.AsNoTracking() on c.ProjectId equals p.Id
                          where Columns.Any(f => f.ProjectId == c.ProjectId && f.UnblocksDependents)
                          select new { c.Id, c.ProjectId, c.Name, c.Position, c.IsDone, c.UnblocksDependents, p.Sequential }).ToListAsync(ct);
        return cols.GroupBy(c => c.ProjectId)
            .SelectMany(g => DependencyRules.ReadyColumnIds(g.Select(c => new ColumnInfo(c.Id, c.Name, c.Position, c.IsDone, false, UnblocksDependents: c.UnblocksDependents)),
                g.First().Sequential))
            .Except(cols.Where(c => c.IsDone).Select(c => c.Id)).ToList();
    }

    protected override void OnModelCreating(ModelBuilder b)
    {
        b.HasDefaultSchema(Schema);
        b.Entity<Project>(e =>
        {
            e.ToTable("projects");
            e.Property(x => x.Code).HasMaxLength(30); // = documents.projects.Code (chép sang)
            e.Property(x => x.Name).HasMaxLength(200);
            e.Property(x => x.Description).HasMaxLength(2000);
            e.Property(x => x.CreatedByName).HasMaxLength(200);
            e.Property(x => x.Kind).HasConversion<string>().HasMaxLength(10);
            e.Property(x => x.Status).HasConversion<string>().HasMaxLength(10);
            e.Property(x => x.BudgetManDays).HasPrecision(10, 2);
            e.Property(x => x.WorkGuide).HasMaxLength(TaskRules.MaxDescription);
            e.HasIndex(x => x.Code).IsUnique().HasDatabaseName("ux_projects_code");
            e.HasMany(x => x.Members).WithOne().HasForeignKey(m => m.ProjectId).OnDelete(DeleteBehavior.Cascade);
            e.HasMany(x => x.Departments).WithOne().HasForeignKey(d => d.ProjectId).OnDelete(DeleteBehavior.Cascade);
        });
        b.Entity<ProjectDepartment>(e =>
        {
            e.ToTable("project_departments");
            e.HasKey(x => new { x.ProjectId, x.DepartmentId });
            e.HasIndex(x => x.DepartmentId).HasDatabaseName("ix_project_departments_department");
        });
        b.Entity<ProjectMember>(e =>
        {
            e.ToTable("members");
            e.HasKey(x => new { x.ProjectId, x.EmployeeId });
            e.Property(x => x.Role).HasConversion<string>().HasMaxLength(10);
            e.HasIndex(x => x.EmployeeId).HasDatabaseName("ix_members_employee");
        });
        b.Entity<Allocation>(e =>
        {
            e.ToTable("allocations");
            e.HasKey(x => new { x.ProjectId, x.EmployeeId, x.Month });
            e.Property(x => x.Percent).HasPrecision(5, 2);
            e.HasIndex(x => new { x.EmployeeId, x.Month }).HasDatabaseName("ix_allocations_employee_month");
            e.HasOne<Project>().WithMany().HasForeignKey(x => x.ProjectId).OnDelete(DeleteBehavior.Cascade);
        });
        b.Entity<ProjectContract>(e =>
        {
            e.ToTable("contracts");
            e.HasKey(x => new { x.ProjectId, x.ContractId });
            e.HasIndex(x => x.ContractId).IsUnique().HasDatabaseName("ux_project_contracts_contract"); // một hợp đồng chỉ thuộc một dự án
            e.HasOne<Project>().WithMany().HasForeignKey(x => x.ProjectId).OnDelete(DeleteBehavior.Cascade);
        });
        b.Entity<AgentSettings>(e =>
        {
            e.ToTable("agent_settings");
            e.Property(x => x.Id).ValueGeneratedNever();
            e.Property(x => x.UpdatedByName).HasMaxLength(200);
        });
        b.Entity<AllocationFreeze>(e =>
        {
            e.ToTable("allocation_freezes");
            e.HasKey(x => x.Month);
        });
        b.Entity<ChangeRequest>(e =>
        {
            e.ToTable("change_requests");
            e.Property(x => x.Title).HasMaxLength(300);
            e.Property(x => x.Description).HasMaxLength(5000);
            e.Property(x => x.DecisionNote).HasMaxLength(1000);
            e.Property(x => x.DecidedByName).HasMaxLength(200);
            e.Property(x => x.CreatedByName).HasMaxLength(200);
            e.Property(x => x.Status).HasConversion<string>().HasMaxLength(10);
            e.Property(x => x.EstimateManDays).HasPrecision(8, 2);
            e.Property(x => x.BudgetAddedManDays).HasPrecision(8, 2);
            e.HasIndex(x => new { x.ProjectId, x.Number }).IsUnique().HasDatabaseName("ux_change_requests_number");
            e.HasOne<Project>().WithMany().HasForeignKey(x => x.ProjectId).OnDelete(DeleteBehavior.Restrict);
        });
        b.Entity<Milestone>(e =>
        {
            e.ToTable("milestones");
            e.Property(x => x.Title).HasMaxLength(200);
            e.Property(x => x.Note).HasMaxLength(1000);
            e.Property(x => x.AcceptedByName).HasMaxLength(200);
            e.Property(x => x.UnacceptedByName).HasMaxLength(200);
            e.Property(x => x.UnacceptReason).HasMaxLength(500);
            e.Property(x => x.Status).HasConversion<string>().HasMaxLength(10);
            e.HasIndex(x => x.ProjectId).HasDatabaseName("ix_milestones_project");
            e.HasIndex(x => x.InstallmentId).IsUnique().HasFilter("\"InstallmentId\" IS NOT NULL").HasDatabaseName("ux_milestones_installment");
            e.HasOne<Project>().WithMany().HasForeignKey(x => x.ProjectId).OnDelete(DeleteBehavior.Restrict);
        });
        b.Entity<MilestoneAttachment>(e =>
        {
            e.ToTable("milestone_attachments");
            e.Property(x => x.FileKey).HasMaxLength(500);
            e.Property(x => x.FileName).HasMaxLength(300);
            e.Property(x => x.ContentType).HasMaxLength(150);
            e.Property(x => x.UploadedByName).HasMaxLength(200);
            e.HasIndex(x => x.MilestoneId).HasDatabaseName("ix_milestone_attachments_milestone");
            e.HasOne<Milestone>().WithMany().HasForeignKey(x => x.MilestoneId).OnDelete(DeleteBehavior.Cascade);
        });
        b.Entity<MilestoneUploadTicket>(e =>
        {
            e.ToTable("milestone_upload_tickets");
            e.Property(x => x.FileKey).HasMaxLength(500);
            e.Property(x => x.FileName).HasMaxLength(300);
            e.Property(x => x.ContentType).HasMaxLength(150);
            e.HasIndex(x => x.CreatedAt).HasDatabaseName("ix_milestone_upload_tickets_created");
            e.HasIndex(x => x.MilestoneId).HasDatabaseName("ix_milestone_upload_tickets_milestone");
        });
        b.Entity<TaskColumn>(e =>
        {
            e.ToTable("task_columns");
            e.Property(x => x.Name).HasMaxLength(TaskColumnRules.MaxName);
            e.Property(x => x.Color).HasMaxLength(7);
            e.Property(x => x.WakeBotIds).HasDefaultValueSql("'{}'::uuid[]"); // TEST-184: bot được đánh thức (rỗng = mọi bot theo dõi)
            e.Property(x => x.Guide).HasMaxLength(TaskColumnRules.MaxGuide); // TEST-186: hướng dẫn cho bot ở cột
            e.HasIndex(x => new { x.ProjectId, x.Position }).HasDatabaseName("ix_task_columns_project");
            e.HasOne<Project>().WithMany().HasForeignKey(x => x.ProjectId).OnDelete(DeleteBehavior.Cascade);
        });
        b.Entity<TaskItem>(e =>
        {
            e.ToTable("tasks");
            e.Property(x => x.Title).HasMaxLength(300);
            e.Property(x => x.Description).HasMaxLength(TaskRules.MaxDescription);
            e.Property(x => x.MediaLinks).HasColumnType("text[]").HasDefaultValueSql("'{}'");
            e.Property(x => x.CreatedByName).HasMaxLength(200);
            e.Property(x => x.EstimateDays).HasPrecision(6, 2);
            e.HasIndex(x => new { x.ProjectId, x.Number }).IsUnique().HasDatabaseName("ux_tasks_number");
            e.HasIndex(x => new { x.AssigneeEmployeeId, x.CompletedAt }).HasDatabaseName("ix_tasks_assignee");
            e.HasIndex(x => x.ColumnId).HasDatabaseName("ix_tasks_column");
            e.HasOne<TaskColumn>().WithMany().HasForeignKey(x => x.ColumnId).OnDelete(DeleteBehavior.Restrict); // xoá cột: chuyển hết việc trước
            e.HasOne<Project>().WithMany().HasForeignKey(x => x.ProjectId).OnDelete(DeleteBehavior.Restrict);
            e.HasOne<Milestone>().WithMany().HasForeignKey(x => x.MilestoneId).OnDelete(DeleteBehavior.SetNull);
        });
        b.Entity<TaskComment>(e =>
        {
            e.ToTable("task_comments");
            e.Property(x => x.Content).HasMaxLength(3000);
            e.Property(x => x.AuthorName).HasMaxLength(200);
            e.Property(x => x.ClientIp).HasMaxLength(64);
            e.Property(x => x.UserAgent).HasMaxLength(300);
            e.HasIndex(x => new { x.TaskId, x.CreatedAt }).HasDatabaseName("ix_task_comments_task");
            e.HasIndex(x => x.CreatedAt).HasDatabaseName("ix_task_comments_time"); // luồng thay đổi (/activity)
            e.HasOne<TaskItem>().WithMany().HasForeignKey(x => x.TaskId).OnDelete(DeleteBehavior.Cascade);
            e.HasMany(x => x.Attachments).WithOne().HasForeignKey(a => a.CommentId).OnDelete(DeleteBehavior.Cascade);
        });
        b.Entity<CommentAttachment>(e =>
        {
            e.ToTable("comment_attachments");
            e.Property(x => x.FileKey).HasMaxLength(500);
            e.Property(x => x.FileName).HasMaxLength(300);
            e.Property(x => x.ContentType).HasMaxLength(150);
            e.HasIndex(x => x.CommentId).HasDatabaseName("ix_comment_attachments_comment");
        });
        b.Entity<CommentUploadTicket>(e =>
        {
            e.ToTable("comment_upload_tickets");
            e.Property(x => x.FileKey).HasMaxLength(500);
            e.Property(x => x.FileName).HasMaxLength(300);
            e.Property(x => x.ContentType).HasMaxLength(150);
            e.HasIndex(x => x.CreatedAt).HasDatabaseName("ix_comment_upload_tickets_created");
            e.HasIndex(x => new { x.UserId, x.CreatedAt }).HasDatabaseName("ix_comment_upload_tickets_user");
            e.HasIndex(x => x.UploadLinkId).HasDatabaseName("ix_comment_upload_tickets_link");
        });
        b.Entity<CommentUploadLink>(e =>
        {
            e.ToTable("comment_upload_links");
            e.Property(x => x.TokenHash).HasMaxLength(64);
            e.HasIndex(x => x.TokenHash).IsUnique().HasDatabaseName("ux_comment_upload_links_token");
            e.HasIndex(x => new { x.TaskId, x.UserId }).HasDatabaseName("ix_comment_upload_links_task_user");
            e.HasOne<TaskItem>().WithMany().HasForeignKey(x => x.TaskId).OnDelete(DeleteBehavior.Cascade);
        });
        b.Entity<TaskDependency>(e =>
        {
            e.ToTable("task_dependencies");
            e.HasKey(x => new { x.TaskId, x.DependsOnId });
            e.HasIndex(x => x.DependsOnId).HasDatabaseName("ix_task_dependencies_on");
            // Xoá việc → xoá luôn quan hệ chờ (cả hai chiều)
            e.HasOne<TaskItem>().WithMany().HasForeignKey(x => x.TaskId).OnDelete(DeleteBehavior.Cascade);
            e.HasOne<TaskItem>().WithMany().HasForeignKey(x => x.DependsOnId).OnDelete(DeleteBehavior.Cascade);
        });
        b.Entity<TaskFollower>(e =>
        {
            e.ToTable("task_followers");
            e.HasKey(x => new { x.TaskId, x.EmployeeId });
            e.HasIndex(x => x.EmployeeId).HasDatabaseName("ix_task_followers_employee"); // việc tôi theo dõi
            e.HasOne<TaskItem>().WithMany().HasForeignKey(x => x.TaskId).OnDelete(DeleteBehavior.Cascade); // xoá việc → xoá người theo dõi
        });
        b.Entity<TaskActivity>(e =>
        {
            e.ToTable("task_activities");
            e.Property(x => x.Kind).HasConversion<string>().HasMaxLength(20);
            e.Property(x => x.From).HasMaxLength(200);
            e.Property(x => x.To).HasMaxLength(200);
            e.Property(x => x.Note).HasMaxLength(TaskWorkflow.MaxNote);
            e.Property(x => x.ActorName).HasMaxLength(200);
            e.HasIndex(x => new { x.TaskId, x.At }).HasDatabaseName("ix_task_activities_task");
            e.HasIndex(x => x.At).HasDatabaseName("ix_task_activities_time"); // luồng thay đổi (/activity)
            e.HasOne<TaskItem>().WithMany().HasForeignKey(x => x.TaskId).OnDelete(DeleteBehavior.Cascade);
        });
        // Sổ tay dự án (TEST-215): trang Markdown theo cây + mọi phiên bản. Tên trang không trùng trong cùng cha — kiểm ở WikiEndpoints (xoá mềm, gốc ParentId null).
        b.Entity<WikiPage>(e =>
        {
            e.ToTable("wiki_pages");
            e.Property(x => x.Title).HasMaxLength(WikiRules.MaxTitle);
            e.Property(x => x.Summary).HasMaxLength(WikiRules.MaxSummary);
            e.Property(x => x.Content).HasMaxLength(WikiRules.MaxContent);
            e.Property(x => x.LockedByName).HasMaxLength(200);
            e.Property(x => x.CreatedByName).HasMaxLength(200);
            e.Property(x => x.UpdatedByName).HasMaxLength(200);
            e.Property(x => x.DeletedByName).HasMaxLength(200);
            e.HasIndex(x => new { x.ProjectId, x.ParentId, x.Position }).HasDatabaseName("ix_wiki_pages_tree");
            e.HasOne<Project>().WithMany().HasForeignKey(x => x.ProjectId).OnDelete(DeleteBehavior.Restrict);
            e.HasOne<WikiPage>().WithMany().HasForeignKey(x => x.ParentId).OnDelete(DeleteBehavior.Restrict);
        });
        b.Entity<WikiPageVersion>(e =>
        {
            e.ToTable("wiki_page_versions");
            e.Property(x => x.Title).HasMaxLength(WikiRules.MaxTitle);
            e.Property(x => x.Summary).HasMaxLength(WikiRules.MaxSummary);
            e.Property(x => x.Content).HasMaxLength(WikiRules.MaxContent);
            e.Property(x => x.EditedByName).HasMaxLength(200);
            e.Property(x => x.Note).HasMaxLength(WikiRules.MaxNote);
            e.HasIndex(x => new { x.PageId, x.Version }).IsUnique().HasDatabaseName("ux_wiki_page_versions_page_version");
            e.HasOne<WikiPage>().WithMany().HasForeignKey(x => x.PageId).OnDelete(DeleteBehavior.Cascade);
        });
        // Dự án làm việc gần nhất theo người (TEST-275). Không FK sang Organization (khác schema).
        b.Entity<ProjectRecent>(e =>
        {
            e.ToTable("project_recents");
            e.HasKey(x => new { x.EmployeeId, x.ProjectId });
            e.HasOne<Project>().WithMany().HasForeignKey(x => x.ProjectId).OnDelete(DeleteBehavior.Cascade);
        });
        // Tuỳ chọn giao diện sổ tay theo người + dự án (vị trí mục lục). Không FK sang Identity (khác schema).
        b.Entity<WikiViewPref>(e =>
        {
            e.ToTable("wiki_view_prefs");
            e.HasKey(x => new { x.ProjectId, x.UserId });
            e.Property(x => x.TocSide).HasMaxLength(5);
            e.HasOne<Project>().WithMany().HasForeignKey(x => x.ProjectId).OnDelete(DeleteBehavior.Cascade);
        });
        // Chia sẻ công khai trang sổ tay có thời hạn (TEST-228). DB giữ SHA-256 token (unique) + mật khẩu băm.
        b.Entity<WikiShareLink>(e =>
        {
            e.ToTable("wiki_share_links");
            e.Property(x => x.Scope).HasMaxLength(10).HasDefaultValue(WikiShareRules.ScopePages);
            e.Property(x => x.Label).HasMaxLength(WikiShareRules.MaxLabel);
            e.Property(x => x.RecipientName).HasMaxLength(WikiShareRules.MaxRecipient);
            e.Property(x => x.TokenHash).HasMaxLength(64);
            e.Property(x => x.PasswordHash).HasMaxLength(200);
            e.Property(x => x.CreatedByName).HasMaxLength(200);
            e.Property(x => x.RevokedByName).HasMaxLength(200);
            e.HasIndex(x => x.TokenHash).IsUnique().HasDatabaseName("ux_wiki_share_links_token");
            e.HasIndex(x => new { x.ProjectId, x.RootPageId }).HasDatabaseName("ix_wiki_share_links_project_page");
            e.HasOne<Project>().WithMany().HasForeignKey(x => x.ProjectId).OnDelete(DeleteBehavior.Cascade);
            e.HasOne<WikiPage>().WithMany().HasForeignKey(x => x.RootPageId).OnDelete(DeleteBehavior.Restrict);
        });
        b.Entity<WikiSharePage>(e =>
        {
            e.ToTable("wiki_share_link_pages");
            e.HasKey(x => new { x.LinkId, x.PageId });
            e.HasIndex(x => x.PageId).HasDatabaseName("ix_wiki_share_link_pages_page");
            e.HasOne<WikiShareLink>().WithMany().HasForeignKey(x => x.LinkId).OnDelete(DeleteBehavior.Cascade);
            e.HasOne<WikiPage>().WithMany().HasForeignKey(x => x.PageId).OnDelete(DeleteBehavior.Restrict);
        });
        b.Entity<WikiShareView>(e =>
        {
            e.ToTable("wiki_share_views");
            e.Property(x => x.Ip).HasMaxLength(64);
            e.Property(x => x.UserAgent).HasMaxLength(UserAgents.MaxLength);
            e.HasIndex(x => new { x.LinkId, x.At }).HasDatabaseName("ix_wiki_share_views_link_at");
            e.HasOne<WikiShareLink>().WithMany().HasForeignKey(x => x.LinkId).OnDelete(DeleteBehavior.Cascade);
        });
    }
}

public sealed class DesignTimeFactory : IDesignTimeDbContextFactory<ProjectsDbContext>
{
    public ProjectsDbContext CreateDbContext(string[] args) =>
        new(new DbContextOptionsBuilder<ProjectsDbContext>()
            .UseNpgsql("Host=localhost;Database=design_time", o => o.MigrationsHistoryTable("__ef_migrations", ProjectsDbContext.Schema))
            .Options);
}

/// <summary>
/// Chạy migration, rồi chép dự án + thành viên còn thiếu từ module Documents (dự án tạo trước 2026-11-08) — giữ nguyên Id.
/// Idempotent: chỉ thêm dự án chưa có; bảng cũ không bị sửa / xoá. Đăng ký SAU DocumentsModule (bảng cũ đã migrate).
/// </summary>
internal sealed class ProjectsMigrator(IServiceProvider sp, IConfiguration config, ILogger<ProjectsMigrator> log) : IHostedService
{
    public async Task StartAsync(CancellationToken ct)
    {
        if (!config.GetValue("Database:MigrateOnStartup", true)) return;
        using var scope = sp.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<ProjectsDbContext>();
        await db.Database.MigrateAsync(ct);
        await EnsureColumnsAsync(db, ct);
        IReadOnlyList<LegacyProject> legacy;
        try { legacy = await scope.ServiceProvider.GetRequiredService<ILegacyDocumentProjects>().ListAsync(ct); }
        catch (Exception ex) { log.LogWarning(ex, "Không đọc được dự án cũ ở module Documents — bỏ qua bước chép"); return; }
        var have = (await db.Projects.Select(p => p.Id).ToListAsync(ct)).ToHashSet();
        var codes = (await db.Projects.Select(p => p.Code).ToListAsync(ct)).ToHashSet();
        var added = 0;
        foreach (var l in legacy.Where(l => !have.Contains(l.Id)))
        {
            if (!codes.Add(l.Code)) { log.LogWarning("Dự án cũ {Code} trùng mã với dự án mới — không chép", l.Code); continue; }
            var p = new Project
            {
                Id = l.Id, Code = l.Code, Name = l.Name, Description = l.Description, Kind = ProjectKind.Internal,
                Status = l.Closed ? ProjectStatus.Closed : ProjectStatus.Active, CreatedAt = l.CreatedAt, CreatedByName = l.CreatedByName,
                StartOn = DateOnly.FromDateTime(l.CreatedAt.UtcDateTime),
            };
            if (l.DepartmentId is { } dep) p.Departments.Add(new ProjectDepartment { DepartmentId = dep, IsLead = true, CreatedAt = l.CreatedAt });
            foreach (var m in l.Members)
                p.Members.Add(new ProjectMember { EmployeeId = m.EmployeeId, Role = (ProjectMemberRole)m.Role, AddedAt = m.AddedAt });
            db.Projects.Add(p);
            added++;
        }
        if (added > 0)
        {
            await db.SaveChangesAsync(ct);
            log.LogInformation("Đã chép {Count} dự án từ module Documents sang Projects", added);
            await EnsureColumnsAsync(db, ct);
        }
    }

    /// <summary>Dự án chưa có cột trạng thái (vd vừa chép từ Documents) → thêm 4 cột mặc định. Idempotent.</summary>
    private static async Task EnsureColumnsAsync(ProjectsDbContext db, CancellationToken ct)
    {
        var missing = await db.Projects.Where(p => !db.Columns.Any(c => c.ProjectId == p.Id)).Select(p => p.Id).ToListAsync(ct);
        if (missing.Count == 0) return;
        foreach (var id in missing) db.Columns.AddRange(TaskColumnRules.Defaults(id));
        await db.SaveChangesAsync(ct);
    }

    public Task StopAsync(CancellationToken ct) => Task.CompletedTask;
}
