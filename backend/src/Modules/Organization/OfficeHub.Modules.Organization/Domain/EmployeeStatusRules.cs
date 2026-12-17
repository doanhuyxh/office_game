namespace OfficeHub.Modules.Organization.Domain;

/// <summary>Đổi trạng thái nhân viên qua form sửa: chỉ Thử việc ↔ Chính thức. Nghỉ việc / Khôi phục có chức năng riêng.</summary>
public static class EmployeeStatusRules
{
    /// <summary>
    /// Form sửa muốn đổi trạng thái của người đã nghỉ việc (sang Thử việc / Chính thức) → phải dùng "Khôi phục"
    /// để xoá ngày nghỉ việc và mở khoá tài khoản. <paramref name="requested"/> trống hoặc không hợp lệ → không tính là đổi.
    /// </summary>
    public static bool ReactivatesViaForm(EmployeeStatus current, string? requested) =>
        current == EmployeeStatus.Resigned
        && Enum.TryParse<EmployeeStatus>(requested, true, out var st)
        && st != EmployeeStatus.Resigned;
}
