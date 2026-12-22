namespace OfficeHub.Modules.Organization.Domain;

public static class AdminProtection
{
    public const string SelfResignMessage = "Không thể tự cho mình nghỉ việc — nhờ HR khác hoặc admin";
    public const string AdminResignMessage = "Chỉ admin được cho tài khoản admin nghỉ việc";
    public const string AdminBotMessage = "Chỉ admin được đánh dấu bot cho tài khoản admin";
    public const string LastAdminMessage = "Phải còn ít nhất 1 admin đang hoạt động";

    public sealed record Check(string? Forbidden, string? Conflict)
    {
        public static readonly Check Ok = new(null, null);
        public bool Allowed => Forbidden is null && Conflict is null;
    }

    public readonly record struct Target(Guid UserId, bool IsAdmin);

    public static Check CanResign(Guid? callerUserId, bool callerIsAdmin, IReadOnlyCollection<Target> targets, IReadOnlyCollection<Guid> activeAdminIds)
    {
        if (callerUserId is { } me && targets.Any(t => t.UserId == me)) return new(SelfResignMessage, null);
        var admins = targets.Where(t => t.IsAdmin).Select(t => t.UserId).ToHashSet();
        if (admins.Count == 0) return Check.Ok;
        if (!callerIsAdmin) return new(AdminResignMessage, null);
        return LeavesNoAdmin(activeAdminIds, admins) ? new(null, LastAdminMessage) : Check.Ok;
    }

    public static Check CanSetBot(bool callerIsAdmin, bool targetIsAdmin) =>
        targetIsAdmin && !callerIsAdmin ? new(AdminBotMessage, null) : Check.Ok;

    public static Check CanDropAdminRole(Guid target, bool targetIsAdmin, bool keepsAdmin, IReadOnlyCollection<Guid> activeAdminIds) =>
        targetIsAdmin && !keepsAdmin && LeavesNoAdmin(activeAdminIds, new HashSet<Guid> { target }) ? new(null, LastAdminMessage) : Check.Ok;

    private static bool LeavesNoAdmin(IReadOnlyCollection<Guid> activeAdminIds, IReadOnlySet<Guid> removing) =>
        !activeAdminIds.Any(id => !removing.Contains(id));
}
