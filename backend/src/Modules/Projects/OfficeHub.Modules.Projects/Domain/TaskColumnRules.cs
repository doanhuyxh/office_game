using System.Text.RegularExpressions;

namespace OfficeHub.Modules.Projects.Domain;

public sealed record ColumnInfo(Guid Id, string Name, int Position, bool IsDone, bool ApproverOnly, bool WakeFollowers = false, IReadOnlyList<Guid>? WakeBotIds = null,
    bool UnblocksDependents = false);

public static partial class TaskColumnRules
{
    public const int MaxColumns = 15;
    public const int MaxName = 50;
    public const string DefaultColor = "#64748b";
    public const int MaxGuide = 10_000;

    public static string? CleanGuide(string? s) => string.IsNullOrWhiteSpace(s) ? null : s.Replace("\r\n", "\n").Trim();

    public static string? GuideError(string? guide, bool wakeFollowers)
    {
        var clean = CleanGuide(guide);
        if (clean is null) return null;
        if (clean.Length > MaxGuide) return $"Hướng dẫn tối đa {MaxGuide:N0} ký tự";
        return wakeFollowers ? null : "Bật \"Đánh thức bot theo dõi\" để soạn hướng dẫn cho cột";
    }

    public static string? ActiveGuide(bool wakeFollowers, string? guide) => wakeFollowers ? CleanGuide(guide) : null;

    public static readonly string[] Palette =
        ["#64748b", "#3b82f6", "#06b6d4", "#8b5cf6", "#ec4899", "#ef4444", "#f97316", "#f59e0b", "#84cc16", "#22c55e"];

    public static List<TaskColumn> Defaults(Guid projectId) =>
    [
        new() { ProjectId = projectId, Name = "Cần làm", Position = 0, Color = "#64748b" },
        new() { ProjectId = projectId, Name = "Đang làm", Position = 1, Color = "#3b82f6" },
        new() { ProjectId = projectId, Name = "Chờ review", Position = 2, Color = "#f59e0b", WakeFollowers = true },
        new() { ProjectId = projectId, Name = "Xong", Position = 3, Color = "#22c55e", IsDone = true, ApproverOnly = true },
    ];

    [GeneratedRegex("^#[0-9a-fA-F]{6}$")]
    private static partial Regex HexColor();

    public static bool IsValidColor(string? c) => c is not null && HexColor().IsMatch(c);

    public static string NormalizeName(string? name) => string.Join(' ', (name ?? "").Split(' ', StringSplitOptions.RemoveEmptyEntries));

    public static string? NameError(string name, IEnumerable<ColumnInfo> columns, Guid? selfId)
    {
        if (name.Length == 0) return "Nhập tên trạng thái";
        if (name.Length > MaxName) return $"Tên trạng thái tối đa {MaxName} ký tự";
        return columns.Any(c => c.Id != selfId && string.Equals(c.Name, name, StringComparison.OrdinalIgnoreCase)) ? "Tên trạng thái đã có trong dự án" : null;
    }

    public static string? AddError(int count) => count >= MaxColumns ? $"Một dự án tối đa {MaxColumns} trạng thái" : null;

    public static string? UnsetDoneError(ColumnInfo self, bool isDone, IEnumerable<ColumnInfo> columns) =>
        self.IsDone && !isDone && !columns.Any(c => c.Id != self.Id && c.IsDone) ? "Dự án cần ít nhất một trạng thái hoàn thành" : null;

    public static string? DeleteError(ColumnInfo self, IReadOnlyList<ColumnInfo> columns, bool hasTasks, Guid? moveTo)
    {
        if (columns.Count <= 1) return "Dự án cần ít nhất một trạng thái";
        if (self.IsDone && !columns.Any(c => c.Id != self.Id && c.IsDone)) return "Không xoá trạng thái hoàn thành cuối cùng";
        if (moveTo is { } m && (m == self.Id || columns.All(c => c.Id != m))) return "Trạng thái nhận việc không hợp lệ";
        return hasTasks && moveTo is null ? "Trạng thái còn công việc — chọn trạng thái để chuyển việc sang" : null;
    }

    public static bool IsPermutation(IReadOnlyList<Guid> ids, IEnumerable<ColumnInfo> columns)
    {
        var have = columns.Select(c => c.Id).ToHashSet();
        return ids.Count == have.Count && ids.Distinct().Count() == ids.Count && ids.All(have.Contains);
    }
}
