using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace OfficeHub.Modules.Chat.Infrastructure.Migrations
{
    /// <inheritdoc />
    public partial class ChatClearHistory : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<DateTimeOffset>(
                name: "ClearedAt",
                schema: "chat",
                table: "conversations",
                type: "timestamp with time zone",
                nullable: true);

            migrationBuilder.AddColumn<Guid>(
                name: "ClearedBy",
                schema: "chat",
                table: "conversations",
                type: "uuid",
                nullable: true);

            migrationBuilder.AddColumn<long>(
                name: "ClearedSeq",
                schema: "chat",
                table: "conversations",
                type: "bigint",
                nullable: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "ClearedAt",
                schema: "chat",
                table: "conversations");

            migrationBuilder.DropColumn(
                name: "ClearedBy",
                schema: "chat",
                table: "conversations");

            migrationBuilder.DropColumn(
                name: "ClearedSeq",
                schema: "chat",
                table: "conversations");
        }
    }
}
