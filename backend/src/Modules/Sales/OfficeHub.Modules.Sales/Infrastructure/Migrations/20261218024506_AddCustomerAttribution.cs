using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace OfficeHub.Modules.Sales.Infrastructure.Migrations
{
    /// <inheritdoc />
    public partial class AddCustomerAttribution : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<string>(
                name: "Attribution",
                schema: "sales",
                table: "customers",
                type: "jsonb",
                nullable: true);

            migrationBuilder.CreateIndex(
                name: "ix_customers_attribution",
                schema: "sales",
                table: "customers",
                column: "Attribution")
                .Annotation("Npgsql:IndexMethod", "gin");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropIndex(
                name: "ix_customers_attribution",
                schema: "sales",
                table: "customers");

            migrationBuilder.DropColumn(
                name: "Attribution",
                schema: "sales",
                table: "customers");
        }
    }
}
