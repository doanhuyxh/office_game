using Microsoft.EntityFrameworkCore;

namespace OfficeHub.Modules.Projects.Infrastructure;

/// <summary>Ghi "lần cuối làm việc" của một nhân viên trong một dự án (TEST-275) — gọi SAU khi thao tác đã lưu thành công.</summary>
internal static class ProjectRecents
{
    /// <summary>Upsert <c>projects.project_recents</c>; không có hồ sơ nhân viên (vd admin) thì bỏ qua. Không giữ mốc cũ hơn mốc đang có.</summary>
    public static async Task TouchAsync(ProjectsDbContext db, Guid? employeeId, Guid projectId, DateTimeOffset now, CancellationToken ct)
    {
        if (employeeId is not { } emp) return;
        await db.Database.ExecuteSqlInterpolatedAsync($"""
            INSERT INTO projects.project_recents ("EmployeeId", "ProjectId", "LastWorkedAt") VALUES ({emp}, {projectId}, {now})
            ON CONFLICT ("EmployeeId", "ProjectId") DO UPDATE SET "LastWorkedAt" = GREATEST(projects.project_recents."LastWorkedAt", excluded."LastWorkedAt")
            """, ct);
    }
}
