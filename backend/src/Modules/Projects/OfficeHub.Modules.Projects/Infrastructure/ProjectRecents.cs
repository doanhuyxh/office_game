using Microsoft.EntityFrameworkCore;

namespace OfficeHub.Modules.Projects.Infrastructure;

internal static class ProjectRecents
{
    public static async Task TouchAsync(ProjectsDbContext db, Guid? employeeId, Guid projectId, DateTimeOffset now, CancellationToken ct)
    {
        if (employeeId is not { } emp) return;
        await db.Database.ExecuteSqlInterpolatedAsync($"""
            INSERT INTO projects.project_recents ("EmployeeId", "ProjectId", "LastWorkedAt") VALUES ({emp}, {projectId}, {now})
            ON CONFLICT ("EmployeeId", "ProjectId") DO UPDATE SET "LastWorkedAt" = GREATEST(projects.project_recents."LastWorkedAt", excluded."LastWorkedAt")
            """, ct);
    }
}
