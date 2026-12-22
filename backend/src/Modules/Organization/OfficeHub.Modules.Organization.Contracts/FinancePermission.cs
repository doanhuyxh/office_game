namespace OfficeHub.Modules.Organization.Contracts;

[Flags]
public enum FinancePermission
{
    None = 0,
    View = 1,
    Record = 2,
    Approve = 4,
    Admin = 8,
}

public static class FinancePermissions
{
    public const int AllBits = (int)(FinancePermission.View | FinancePermission.Record | FinancePermission.Approve | FinancePermission.Admin);

    public static bool IsValid(int value) => value >= 0 && (value & ~AllBits) == 0;

    public static FinancePermission Normalize(int value)
    {
        var p = (FinancePermission)(value & AllBits);
        return p != FinancePermission.None ? p | FinancePermission.View : p;
    }

    public static bool Has(this FinancePermission granted, FinancePermission required) =>
        required != FinancePermission.None && (granted & required) == required;
}
