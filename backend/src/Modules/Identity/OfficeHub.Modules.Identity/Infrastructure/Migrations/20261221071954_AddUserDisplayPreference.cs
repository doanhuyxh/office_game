using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace OfficeHub.Modules.Identity.Infrastructure.Migrations
{
    /// <inheritdoc />
    public partial class AddUserDisplayPreference : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AlterColumn<string>(
                name: "Theme",
                schema: "identity",
                table: "user_preferences",
                type: "jsonb",
                nullable: true,
                oldClrType: typeof(string),
                oldType: "jsonb");

            migrationBuilder.AddColumn<string>(
                name: "Display",
                schema: "identity",
                table: "user_preferences",
                type: "jsonb",
                nullable: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "Display",
                schema: "identity",
                table: "user_preferences");

            // Dòng chỉ có Display (Theme null) không còn ý nghĩa khi quay về Theme NOT NULL.
            migrationBuilder.Sql("""DELETE FROM identity.user_preferences WHERE "Theme" IS NULL;""");

            migrationBuilder.AlterColumn<string>(
                name: "Theme",
                schema: "identity",
                table: "user_preferences",
                type: "jsonb",
                nullable: false,
                defaultValue: "{}",
                oldClrType: typeof(string),
                oldType: "jsonb",
                oldNullable: true);
        }
    }
}
