using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace OfficeHub.Modules.Projects.Infrastructure.Migrations
{
    /// <inheritdoc />
    public partial class MilestoneUnaccept : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<DateOnly>(
                name: "InstallmentDueBefore",
                schema: "projects",
                table: "milestones",
                type: "date",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "UnacceptReason",
                schema: "projects",
                table: "milestones",
                type: "character varying(500)",
                maxLength: 500,
                nullable: true);

            migrationBuilder.AddColumn<DateTimeOffset>(
                name: "UnacceptedAt",
                schema: "projects",
                table: "milestones",
                type: "timestamp with time zone",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "UnacceptedByName",
                schema: "projects",
                table: "milestones",
                type: "character varying(200)",
                maxLength: 200,
                nullable: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "InstallmentDueBefore",
                schema: "projects",
                table: "milestones");

            migrationBuilder.DropColumn(
                name: "UnacceptReason",
                schema: "projects",
                table: "milestones");

            migrationBuilder.DropColumn(
                name: "UnacceptedAt",
                schema: "projects",
                table: "milestones");

            migrationBuilder.DropColumn(
                name: "UnacceptedByName",
                schema: "projects",
                table: "milestones");
        }
    }
}
