using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace OfficeHub.Modules.Sales.Infrastructure.Migrations
{
    /// <inheritdoc />
    public partial class NormalizePhoneE164 : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            // TEST-320: SĐT khách hàng / người liên hệ về E.164 (+84912345678). Chỉ đổi các dạng chắc chắn (VN 0…, 84…, +84 0…, 00…, +… có
            // dấu cách / chấm / gạch / ngoặc); số không nhận ra giữ nguyên — FE gắn nhãn "SĐT chưa chuẩn", sửa khách thì phải nhập lại cho đúng.
            foreach (var table in new[] { "customers", "contacts" })
                migrationBuilder.Sql($$"""
                    UPDATE sales.{{table}} SET "Phone" = CASE
                        WHEN c ~ '^\+840[1-9][0-9]{8,9}$' THEN '+84' || substr(c, 5)
                        WHEN c ~ '^\+[1-9][0-9]{7,14}$' THEN c
                        WHEN c ~ '^00[1-9][0-9]{7,14}$' THEN '+' || substr(c, 3)
                        WHEN c ~ '^0[1-9][0-9]{8,9}$' THEN '+84' || substr(c, 2)
                        WHEN c ~ '^84[1-9][0-9]{8,9}$' THEN '+' || c
                        ELSE "Phone" END
                    FROM (SELECT "Id" AS id, regexp_replace("Phone", '[\s.()-]', '', 'g') AS c FROM sales.{{table}} WHERE "Phone" IS NOT NULL) n
                    WHERE sales.{{table}}."Id" = n.id;
                    """);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            // Chuẩn hoá dữ liệu — không đảo ngược (dạng cũ không lưu lại; E.164 vẫn là SĐT hợp lệ).
        }
    }
}
