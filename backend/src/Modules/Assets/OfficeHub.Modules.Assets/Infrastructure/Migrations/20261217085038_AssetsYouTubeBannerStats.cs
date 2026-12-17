using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace OfficeHub.Modules.Assets.Infrastructure.Migrations
{
    /// <inheritdoc />
    public partial class AssetsYouTubeBannerStats : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<string>(
                name: "BannerUrl",
                schema: "assets",
                table: "social_youtube_channels",
                type: "character varying(1000)",
                maxLength: 1000,
                nullable: true);

            migrationBuilder.CreateTable(
                name: "social_youtube_channel_stats",
                schema: "assets",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uuid", nullable: false),
                    AccountId = table.Column<Guid>(type: "uuid", nullable: false),
                    Date = table.Column<DateOnly>(type: "date", nullable: false),
                    SubscriberCount = table.Column<long>(type: "bigint", nullable: true),
                    ViewCount = table.Column<long>(type: "bigint", nullable: true),
                    VideoCount = table.Column<long>(type: "bigint", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_social_youtube_channel_stats", x => x.Id);
                    table.ForeignKey(
                        name: "FK_social_youtube_channel_stats_social_accounts_AccountId",
                        column: x => x.AccountId,
                        principalSchema: "assets",
                        principalTable: "social_accounts",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateIndex(
                name: "ux_social_youtube_channel_stats_account_date",
                schema: "assets",
                table: "social_youtube_channel_stats",
                columns: new[] { "AccountId", "Date" },
                unique: true);

            // TEST-301: số liệu đang có của kênh đã đồng bộ thành công → dòng lịch sử đầu tiên (ngày giờ VN của lần đồng bộ đó)
            migrationBuilder.Sql("""
                INSERT INTO assets.social_youtube_channel_stats ("Id", "AccountId", "Date", "SubscriberCount", "ViewCount", "VideoCount")
                SELECT gen_random_uuid(), c."AccountId", (c."SyncedAt" AT TIME ZONE 'Asia/Ho_Chi_Minh')::date, c."SubscriberCount", c."ViewCount", c."VideoCount"
                FROM assets.social_youtube_channels c
                WHERE c."SyncedAt" IS NOT NULL
                ON CONFLICT DO NOTHING;
                """);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "social_youtube_channel_stats",
                schema: "assets");

            migrationBuilder.DropColumn(
                name: "BannerUrl",
                schema: "assets",
                table: "social_youtube_channels");
        }
    }
}
