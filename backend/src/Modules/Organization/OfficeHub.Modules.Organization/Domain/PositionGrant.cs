namespace OfficeHub.Modules.Organization.Domain;

public static class PositionGrant
{
    public const string SelfGrantMessage = "Không tự gán cho mình chức vụ có quyền tài chính / quản lý cột công việc — nhờ HR khác hoặc admin";

    public static bool IsPrivileged(int financePermissions, bool manageTaskColumns) => financePermissions != 0 || manageTaskColumns;

    public static bool BlocksSelfGrant(bool isSelf, bool isAdmin, Guid? currentPositionId, Guid? newPositionId, bool newIsPrivileged) =>
        isSelf && !isAdmin && newPositionId is not null && newPositionId != currentPositionId && newIsPrivileged;
}
