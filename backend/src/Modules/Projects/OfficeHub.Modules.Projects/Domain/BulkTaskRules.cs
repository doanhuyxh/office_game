namespace OfficeHub.Modules.Projects.Domain;

public static class BulkTaskActions
{
    public const string Move = "move";
    public const string Assign = "assign";
    public const string Due = "due";
    public const string Follow = "follow";
    public const string Unfollow = "unfollow";
    public const string Delete = "delete";
    public static readonly IReadOnlyList<string> All = [Move, Assign, Due, Follow, Unfollow, Delete];
}

public static class BulkDueModes
{
    public const string Set = "set";
    public const string Clear = "clear";
    public const string Shift = "shift";
    public static readonly IReadOnlyList<string> All = [Set, Clear, Shift];
}

public static class BulkTaskRules
{
    public const int MaxIds = 100;
    public const int MaxShiftDays = 365;
    public const string DeleteConfirmWord = "delete";

    public static bool IsDeleteConfirmed(string? typed) => string.Equals(typed?.Trim(), DeleteConfirmWord, StringComparison.OrdinalIgnoreCase);

    public static DateOnly? ShiftDue(DateOnly? current, int days) => current?.AddDays(days);

    public static string? RequestError(string? action, int idCount, bool hasColumn, bool hasFollower, string? dueMode, int shiftDays, bool hasDueOn, string? confirm)
    {
        if (action is null || !BulkTaskActions.All.Contains(action)) return "Thao tác không hợp lệ";
        if (idCount == 0) return "Chưa chọn việc nào";
        if (idCount > MaxIds) return $"Mỗi lần chỉ thao tác tối đa {MaxIds} việc";
        switch (action)
        {
            case BulkTaskActions.Move when !hasColumn: return "Chọn trạng thái cần chuyển tới";
            case BulkTaskActions.Follow or BulkTaskActions.Unfollow when !hasFollower: return "Chọn người theo dõi";
            case BulkTaskActions.Due:
                if (dueMode is null || !BulkDueModes.All.Contains(dueMode)) return "Cách đổi hạn không hợp lệ";
                if (dueMode == BulkDueModes.Set && !hasDueOn) return "Chọn ngày hạn";
                if (dueMode == BulkDueModes.Shift && (shiftDays == 0 || Math.Abs(shiftDays) > MaxShiftDays)) return $"Số ngày dời từ 1 đến {MaxShiftDays} (âm = lùi lại)";
                break;
            case BulkTaskActions.Delete when !IsDeleteConfirmed(confirm): return $"Gõ \"{DeleteConfirmWord}\" để xác nhận xoá";
        }
        return null;
    }
}
