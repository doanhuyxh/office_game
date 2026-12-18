using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace OfficeHub.Modules.Organization.Infrastructure.Migrations
{
    /// <inheritdoc />
    public partial class NormalizeEmployeePhoneE164 : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            // TEST-325: SĐT nhân viên + người liên hệ khẩn cấp về E.164 (+84912345678), cùng quy tắc với khách hàng (TEST-320 NormalizePhoneE164).
            // Chỉ đổi các dạng chắc chắn; số không nhận ra giữ nguyên — FE gắn nhãn "SĐT chưa chuẩn", sửa hồ sơ thì phải nhập lại cho đúng.
            foreach (var column in new[] { "Phone", "EmergencyContactPhone" })
                migrationBuilder.Sql($$"""
                    UPDATE org.employees SET "{{column}}" = CASE
                        WHEN c ~ '^\+840[1-9][0-9]{8,9}$' THEN '+84' || substr(c, 5)
                        WHEN c ~ '^\+[1-9][0-9]{7,14}$' THEN c
                        WHEN c ~ '^00[1-9][0-9]{7,14}$' THEN '+' || substr(c, 3)
                        WHEN c ~ '^0[1-9][0-9]{8,9}$' THEN '+84' || substr(c, 2)
                        WHEN c ~ '^84[1-9][0-9]{8,9}$' THEN '+' || c
                        ELSE "{{column}}" END
                    FROM (SELECT "Id" AS id, regexp_replace("{{column}}", '[\s.()-]', '', 'g') AS c FROM org.employees WHERE "{{column}}" IS NOT NULL) n
                    WHERE org.employees."Id" = n.id;
                    """);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            // Chuẩn hoá dữ liệu — không đảo ngược (dạng cũ không lưu lại; E.164 vẫn là SĐT hợp lệ).
        }
    }
}
