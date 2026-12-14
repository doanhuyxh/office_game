using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace OfficeHub.Modules.Identity.Infrastructure.Migrations
{
    /// <inheritdoc />
    public partial class OAuthGrantDevice : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<string>(
                name: "CreatedIp",
                schema: "identity",
                table: "oauth_grants",
                type: "character varying(64)",
                maxLength: 64,
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "CreatedUserAgent",
                schema: "identity",
                table: "oauth_grants",
                type: "character varying(300)",
                maxLength: 300,
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "LastIp",
                schema: "identity",
                table: "oauth_grants",
                type: "character varying(64)",
                maxLength: 64,
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "LastUserAgent",
                schema: "identity",
                table: "oauth_grants",
                type: "character varying(300)",
                maxLength: 300,
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "Ip",
                schema: "identity",
                table: "oauth_codes",
                type: "character varying(64)",
                maxLength: 64,
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "UserAgent",
                schema: "identity",
                table: "oauth_codes",
                type: "character varying(300)",
                maxLength: 300,
                nullable: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "CreatedIp",
                schema: "identity",
                table: "oauth_grants");

            migrationBuilder.DropColumn(
                name: "CreatedUserAgent",
                schema: "identity",
                table: "oauth_grants");

            migrationBuilder.DropColumn(
                name: "LastIp",
                schema: "identity",
                table: "oauth_grants");

            migrationBuilder.DropColumn(
                name: "LastUserAgent",
                schema: "identity",
                table: "oauth_grants");

            migrationBuilder.DropColumn(
                name: "Ip",
                schema: "identity",
                table: "oauth_codes");

            migrationBuilder.DropColumn(
                name: "UserAgent",
                schema: "identity",
                table: "oauth_codes");
        }
    }
}
