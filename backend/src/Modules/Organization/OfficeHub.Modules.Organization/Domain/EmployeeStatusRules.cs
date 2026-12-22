namespace OfficeHub.Modules.Organization.Domain;

public static class EmployeeStatusRules
{
    public static bool ReactivatesViaForm(EmployeeStatus current, string? requested) =>
        current == EmployeeStatus.Resigned
        && Enum.TryParse<EmployeeStatus>(requested, true, out var st)
        && st != EmployeeStatus.Resigned;
}
