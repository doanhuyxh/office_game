namespace OfficeHub.Modules.Organization.Domain;

/// <summary>
/// Tách nhiệm vụ khi gán chức vụ (TEST-312, như TEST-10): HR không tự gán cho CHÍNH MÌNH chức vụ mang quyền đặc biệt
/// (quyền tài chính hoặc quản lý cột công việc) — nếu không HR tự mở được quyền duyệt chi / quản trị tài chính. Gán cho người khác vẫn được;
/// admin giữ nguyên. Giữ nguyên chức vụ đang có (không đổi) thì không chặn.
/// </summary>
public static class PositionGrant
{
    public const string SelfGrantMessage = "Không tự gán cho mình chức vụ có quyền tài chính / quản lý cột công việc — nhờ HR khác hoặc admin";

    /// <summary>Chức vụ mang quyền đặc biệt: có bất kỳ quyền tài chính nào hoặc được quản lý cột công việc.</summary>
    public static bool IsPrivileged(int financePermissions, bool manageTaskColumns) => financePermissions != 0 || manageTaskColumns;

    /// <param name="isSelf">Hồ sơ được sửa là của chính người gọi.</param>
    /// <param name="isAdmin">Người gọi có vai trò admin.</param>
    /// <param name="newIsPrivileged">Chức vụ mới mang quyền đặc biệt (<see cref="IsPrivileged"/>).</param>
    public static bool BlocksSelfGrant(bool isSelf, bool isAdmin, Guid? currentPositionId, Guid? newPositionId, bool newIsPrivileged) =>
        isSelf && !isAdmin && newPositionId is not null && newPositionId != currentPositionId && newIsPrivileged;
}
