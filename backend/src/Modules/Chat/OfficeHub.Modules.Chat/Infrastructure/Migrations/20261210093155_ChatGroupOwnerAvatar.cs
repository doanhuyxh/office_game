using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace OfficeHub.Modules.Chat.Infrastructure.Migrations
{
    /// <inheritdoc />
    public partial class ChatGroupOwnerAvatar : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<string>(
                name: "AvatarFileKey",
                schema: "chat",
                table: "conversations",
                type: "character varying(500)",
                maxLength: 500,
                nullable: true);

            migrationBuilder.AddColumn<DateTimeOffset>(
                name: "AvatarUpdatedAt",
                schema: "chat",
                table: "conversations",
                type: "timestamp with time zone",
                nullable: true);

            migrationBuilder.AddColumn<Guid>(
                name: "OwnerId",
                schema: "chat",
                table: "conversations",
                type: "uuid",
                nullable: true);

            // TEST-286: chủ nhóm cho nhóm có sẵn — như ChatGroupRules.InitialOwner: người tạo nếu còn là thành viên,
            // không thì thành viên vào sớm nhất (cùng lúc → UserId nhỏ hơn), nhóm rỗng → null.
            migrationBuilder.Sql("""
                UPDATE chat.conversations c
                SET "OwnerId" = COALESCE(
                    (SELECT m."UserId" FROM chat.room_members m WHERE m."ConversationId" = c."Id" AND m."UserId" = c."CreatedBy"),
                    (SELECT m."UserId" FROM chat.room_members m WHERE m."ConversationId" = c."Id" ORDER BY m."JoinedAt", m."UserId" LIMIT 1))
                WHERE c."Type" = 'Group';
                """);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "AvatarFileKey",
                schema: "chat",
                table: "conversations");

            migrationBuilder.DropColumn(
                name: "AvatarUpdatedAt",
                schema: "chat",
                table: "conversations");

            migrationBuilder.DropColumn(
                name: "OwnerId",
                schema: "chat",
                table: "conversations");
        }
    }
}
