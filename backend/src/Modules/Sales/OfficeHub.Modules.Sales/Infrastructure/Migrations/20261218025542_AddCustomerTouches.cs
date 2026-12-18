using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace OfficeHub.Modules.Sales.Infrastructure.Migrations
{
    /// <inheritdoc />
    public partial class AddCustomerTouches : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<string>(
                name: "DuplicateReason",
                schema: "sales",
                table: "customers",
                type: "character varying(500)",
                maxLength: 500,
                nullable: true);

            migrationBuilder.AddColumn<bool>(
                name: "PossibleDuplicate",
                schema: "sales",
                table: "customers",
                type: "boolean",
                nullable: false,
                defaultValue: false);

            migrationBuilder.CreateTable(
                name: "customer_touches",
                schema: "sales",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uuid", nullable: false),
                    CustomerId = table.Column<Guid>(type: "uuid", nullable: false),
                    At = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    LastAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    Count = table.Column<int>(type: "integer", nullable: false),
                    Attribution = table.Column<string>(type: "jsonb", nullable: false),
                    CreatedByEmployeeId = table.Column<Guid>(type: "uuid", nullable: true),
                    CreatedByName = table.Column<string>(type: "character varying(200)", maxLength: 200, nullable: false),
                    Note = table.Column<string>(type: "character varying(500)", maxLength: 500, nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_customer_touches", x => x.Id);
                    table.ForeignKey(
                        name: "FK_customer_touches_customers_CustomerId",
                        column: x => x.CustomerId,
                        principalSchema: "sales",
                        principalTable: "customers",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateIndex(
                name: "ix_customers_email",
                schema: "sales",
                table: "customers",
                column: "Email");

            migrationBuilder.CreateIndex(
                name: "ix_customers_phone",
                schema: "sales",
                table: "customers",
                column: "Phone");

            migrationBuilder.CreateIndex(
                name: "ix_contacts_email",
                schema: "sales",
                table: "contacts",
                column: "Email");

            migrationBuilder.CreateIndex(
                name: "ix_contacts_phone",
                schema: "sales",
                table: "contacts",
                column: "Phone");

            migrationBuilder.CreateIndex(
                name: "ix_customer_touches_customer_at",
                schema: "sales",
                table: "customer_touches",
                columns: new[] { "CustomerId", "At" });

            // TEST-322: so trùng email theo chữ thường — email người liên hệ cũ chưa hạ chữ (email khách đã hạ từ trước).
            migrationBuilder.Sql("""UPDATE sales.contacts SET "Email" = lower("Email") WHERE "Email" IS NOT NULL AND "Email" <> lower("Email");""");
            // Khách đã có nguồn (TEST-321) → lượt đến đầu tiên = nguồn lần đầu, thời điểm = lúc ghi nhận.
            migrationBuilder.Sql("""
                INSERT INTO sales.customer_touches ("Id", "CustomerId", "At", "LastAt", "Count", "Attribution", "CreatedByEmployeeId", "CreatedByName")
                SELECT gen_random_uuid(), c."Id", c."CreatedAt", c."CreatedAt", 1, c."Attribution", NULL, ''
                FROM sales.customers c
                WHERE c."Attribution" IS NOT NULL AND NOT EXISTS (SELECT 1 FROM sales.customer_touches t WHERE t."CustomerId" = c."Id");
                """);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "customer_touches",
                schema: "sales");

            migrationBuilder.DropIndex(
                name: "ix_customers_email",
                schema: "sales",
                table: "customers");

            migrationBuilder.DropIndex(
                name: "ix_customers_phone",
                schema: "sales",
                table: "customers");

            migrationBuilder.DropIndex(
                name: "ix_contacts_email",
                schema: "sales",
                table: "contacts");

            migrationBuilder.DropIndex(
                name: "ix_contacts_phone",
                schema: "sales",
                table: "contacts");

            migrationBuilder.DropColumn(
                name: "DuplicateReason",
                schema: "sales",
                table: "customers");

            migrationBuilder.DropColumn(
                name: "PossibleDuplicate",
                schema: "sales",
                table: "customers");
        }
    }
}
