namespace OfficeHub.Modules.Organization.Domain;

/// <summary>
/// Bảo vệ vai trò admin khi HR / admin cho nghỉ việc, đánh dấu bot, đổi vai trò (TEST-313) — bổ sung bảng "Bảo vệ vai trò admin".
/// Hàm thuần: bên gọi nạp vai trò tài khoản đích + danh sách admin đang hoạt động từ Identity (IAccountService).
/// </summary>
public static class AdminProtection
{
    public const string SelfResignMessage = "Không thể tự cho mình nghỉ việc — nhờ HR khác hoặc admin";
    public const string AdminResignMessage = "Chỉ admin được cho tài khoản admin nghỉ việc";
    public const string AdminBotMessage = "Chỉ admin được đánh dấu bot cho tài khoản admin";
    public const string LastAdminMessage = "Phải còn ít nhất 1 admin đang hoạt động";

    /// <summary>Kết quả kiểm: <see cref="Forbidden"/> → 403, <see cref="Conflict"/> → 409; cả hai null = được.</summary>
    public sealed record Check(string? Forbidden, string? Conflict)
    {
        public static readonly Check Ok = new(null, null);
        public bool Allowed => Forbidden is null && Conflict is null;
    }

    /// <summary>Một tài khoản đích: id tài khoản đăng nhập + đang có vai trò admin.</summary>
    public readonly record struct Target(Guid UserId, bool IsAdmin);

    /// <summary>
    /// Cho nghỉ việc (một người hoặc hàng loạt — khoá đăng nhập): không tự cho mình nghỉ; tài khoản admin chỉ admin cho nghỉ;
    /// sau khi khoá phải còn ≥ 1 admin đang hoạt động. Hồ sơ chưa có tài khoản không nằm trong <paramref name="targets"/>.
    /// </summary>
    public static Check CanResign(Guid? callerUserId, bool callerIsAdmin, IReadOnlyCollection<Target> targets, IReadOnlyCollection<Guid> activeAdminIds)
    {
        if (callerUserId is { } me && targets.Any(t => t.UserId == me)) return new(SelfResignMessage, null);
        var admins = targets.Where(t => t.IsAdmin).Select(t => t.UserId).ToHashSet();
        if (admins.Count == 0) return Check.Ok;
        if (!callerIsAdmin) return new(AdminResignMessage, null);
        return LeavesNoAdmin(activeAdminIds, admins) ? new(null, LastAdminMessage) : Check.Ok;
    }

    /// <summary>Đánh dấu / bỏ đánh dấu bot: tài khoản admin chỉ admin đổi.</summary>
    public static Check CanSetBot(bool callerIsAdmin, bool targetIsAdmin) =>
        targetIsAdmin && !callerIsAdmin ? new(AdminBotMessage, null) : Check.Ok;

    /// <summary>Gỡ vai trò admin của <paramref name="target"/> (tài khoản đang hoạt động) → phải còn admin hoạt động khác.</summary>
    public static Check CanDropAdminRole(Guid target, bool targetIsAdmin, bool keepsAdmin, IReadOnlyCollection<Guid> activeAdminIds) =>
        targetIsAdmin && !keepsAdmin && LeavesNoAdmin(activeAdminIds, new HashSet<Guid> { target }) ? new(null, LastAdminMessage) : Check.Ok;

    private static bool LeavesNoAdmin(IReadOnlyCollection<Guid> activeAdminIds, IReadOnlySet<Guid> removing) =>
        !activeAdminIds.Any(id => !removing.Contains(id));
}
