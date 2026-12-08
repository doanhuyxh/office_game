using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace OfficeHub.Modules.Projects.Infrastructure.Migrations
{
    /// <summary>
    /// TEST-275: dự án làm việc gần nhất theo người. Backfill từ lịch sử việc (tạo / chuyển / giao / đổi hạn / sửa / việc phải chờ / xoá bình luận —
    /// bỏ theo dõi, dấu chặn bot) + bình luận → thứ tự có ngay sau deploy. Việc đã xoá không còn lịch sử nên không tính.
    /// </summary>
    public partial class ProjectRecents : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "project_recents",
                schema: "projects",
                columns: table => new
                {
                    EmployeeId = table.Column<Guid>(type: "uuid", nullable: false),
                    ProjectId = table.Column<Guid>(type: "uuid", nullable: false),
                    LastWorkedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_project_recents", x => new { x.EmployeeId, x.ProjectId });
                    table.ForeignKey(
                        name: "FK_project_recents_projects_ProjectId",
                        column: x => x.ProjectId,
                        principalSchema: "projects",
                        principalTable: "projects",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateIndex(
                name: "IX_project_recents_ProjectId",
                schema: "projects",
                table: "project_recents",
                column: "ProjectId");

            migrationBuilder.Sql("""
                INSERT INTO projects.project_recents ("EmployeeId", "ProjectId", "LastWorkedAt")
                SELECT x.emp, x.pid, MAX(x.at) FROM (
                    SELECT a."ActorEmployeeId" AS emp, t."ProjectId" AS pid, a."At" AS at
                    FROM projects.task_activities a JOIN projects.tasks t ON t."Id" = a."TaskId"
                    WHERE a."ActorEmployeeId" IS NOT NULL
                      AND a."Kind" IN ('Created', 'Moved', 'Assigned', 'DueChanged', 'Edited', 'Depends', 'CommentDeleted')
                    UNION ALL
                    SELECT c."AuthorEmployeeId", t."ProjectId", c."CreatedAt"
                    FROM projects.task_comments c JOIN projects.tasks t ON t."Id" = c."TaskId"
                    WHERE c."AuthorEmployeeId" IS NOT NULL
                ) x
                GROUP BY x.emp, x.pid;
                """);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "project_recents",
                schema: "projects");
        }
    }
}
