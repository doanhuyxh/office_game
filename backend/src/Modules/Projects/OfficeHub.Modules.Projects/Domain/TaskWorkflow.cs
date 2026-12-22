namespace OfficeHub.Modules.Projects.Domain;

public enum MoveNotice { None, AwaitingApproval, Approved, SentBack }

public static class TaskWorkflow
{
    public const int MaxNote = 2000;

    private static int IndexOf(IReadOnlyList<ColumnInfo> columns, Guid id)
    {
        for (var i = 0; i < columns.Count; i++) if (columns[i].Id == id) return i;
        return -1;
    }

    public static bool NeedsNote(IReadOnlyList<ColumnInfo> columns, Guid from, Guid to, bool sequential) =>
        sequential && IndexOf(columns, to) < IndexOf(columns, from);

    public static string? MoveError(IReadOnlyList<ColumnInfo> columns, Guid from, Guid to, bool sequential, bool canApprove, bool hasNote)
    {
        if (from == to) return null;
        int fi = IndexOf(columns, from), ti = IndexOf(columns, to);
        if (ti < 0) return "Trạng thái không thuộc dự án";
        if (fi < 0) return null;
        var src = columns[fi];
        var dst = columns[ti];
        if (ti > fi)
        {
            if (sequential && ti != fi + 1) return $"Phải đi lần lượt từng bước: {src.Name} → {columns[fi + 1].Name}";
            return dst.ApproverOnly && !canApprove ? $"Chỉ quản lý dự án được chuyển việc sang \"{dst.Name}\"" : null;
        }
        if (src.ApproverOnly && !canApprove) return $"Chỉ quản lý dự án được chuyển việc ra khỏi \"{src.Name}\"";
        if (dst.ApproverOnly && !canApprove) return $"Chỉ quản lý dự án được chuyển việc sang \"{dst.Name}\"";
        return sequential && !hasNote ? "Ghi lý do khi chuyển lùi trạng thái" : null;
    }

    public static string? CreateError(IReadOnlyList<ColumnInfo> columns, Guid column, bool sequential, bool canApprove)
    {
        var i = IndexOf(columns, column);
        if (i < 0) return "Trạng thái không thuộc dự án";
        if (sequential)
        {
            var gate = FirstGate(columns);
            if (gate >= 0 && i >= gate) return $"Dự án đi lần lượt: việc mới chỉ ở các trạng thái trước \"{columns[gate].Name}\"";
        }
        return columns[i].ApproverOnly && !canApprove ? $"Chỉ quản lý dự án được tạo việc ở \"{columns[i].Name}\"" : null;
    }

    private static int FirstGate(IReadOnlyList<ColumnInfo> columns)
    {
        for (var i = 0; i < columns.Count; i++) if (columns[i].ApproverOnly || columns[i].IsDone) return i;
        return -1;
    }

    public static MoveNotice Notice(IReadOnlyList<ColumnInfo> columns, Guid from, Guid to, bool hasNote)
    {
        int fi = IndexOf(columns, from), ti = IndexOf(columns, to);
        if (fi < 0 || ti < 0 || fi == ti) return MoveNotice.None;
        if (ti < fi) return hasNote ? MoveNotice.SentBack : MoveNotice.None;
        if (columns[ti].ApproverOnly) return MoveNotice.Approved;
        return ti + 1 < columns.Count && columns[ti + 1].ApproverOnly ? MoveNotice.AwaitingApproval : MoveNotice.None;
    }
}
