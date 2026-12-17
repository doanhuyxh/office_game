using OfficeHub.Modules.Organization.Domain;

namespace OfficeHub.Modules.Organization.Tests;

public class EmployeeStatusRulesTests
{
    [Theory]
    [InlineData(EmployeeStatus.Resigned, "Active", true)]
    [InlineData(EmployeeStatus.Resigned, "probation", true)]
    [InlineData(EmployeeStatus.Resigned, null, false)]      // FE gửi null cho người đã nghỉ → vẫn sửa được trường khác
    [InlineData(EmployeeStatus.Resigned, "Resigned", false)] // bị chặn riêng ở ValidateAsync
    [InlineData(EmployeeStatus.Resigned, "abc", false)]
    [InlineData(EmployeeStatus.Probation, "Active", false)]
    [InlineData(EmployeeStatus.Active, "Probation", false)]
    public void Only_resigned_to_working_status_needs_reactivate(EmployeeStatus current, string? requested, bool expected) =>
        Assert.Equal(expected, EmployeeStatusRules.ReactivatesViaForm(current, requested));
}
