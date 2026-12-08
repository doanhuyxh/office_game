namespace OfficeHub.Modules.Projects.Domain;

/// <summary>
/// Nghiệm thu mốc khi còn việc gắn mốc chưa xong (TEST-276): cảnh báo rồi cho xác nhận, không chặn hẳn —
/// khách có thể nghiệm thu khi còn việc nhỏ. Hàm thuần — test: tests/OfficeHub.Modules.Projects.Tests/MilestoneRulesTests.cs.
/// </summary>
public static class MilestoneRules
{
    public const int MaxNote = 1000;
    /// <summary>Số việc còn mở tối đa liệt kê trong lỗi 409.</summary>
    public const int MaxListedTasks = 10;

    /// <summary>Còn việc chưa xong mà chưa xác nhận <c>force</c> → chặn (409, FE hiện cảnh báo + nút "Vẫn nghiệm thu").</summary>
    public static bool OpenTasksBlock(int openCount, bool force) => openCount > 0 && !force;

    public static string OpenTasksMessage(int openCount) => $"Mốc còn {openCount} việc chưa xong";

    public static string ForcedSuffix(int openCount) => $"(Nghiệm thu khi còn {openCount} việc chưa xong)";

    /// <summary>
    /// Ghi chú lưu vào mốc khi nghiệm thu. Không còn việc mở → ghi chú như cũ (cắt ≤ <see cref="MaxNote"/>; null = giữ ghi chú cũ của mốc).
    /// Còn việc mở (đã <c>force</c>) → nối dòng <see cref="ForcedSuffix"/>; ghi chú dài thì cắt phần ghi chú để dòng tự nối luôn còn.
    /// </summary>
    public static string? AcceptNote(string? note, int openCount)
    {
        if (openCount <= 0) return note is { Length: > MaxNote } ? note[..MaxNote] : note;
        var suffix = ForcedSuffix(openCount);
        if (string.IsNullOrWhiteSpace(note)) return suffix;
        var room = MaxNote - suffix.Length - 1;
        var head = note.Length > room ? note[..room].TrimEnd() : note;
        return $"{head}\n{suffix}";
    }
    /// <summary>Lý do huỷ nghiệm thu: bắt buộc, ≤ 500 ký tự (TEST-278).</summary>
    public const int MaxUnacceptReason = 500;

    /// <summary>
    /// Ghi chú của mốc sau khi huỷ nghiệm thu (TEST-278): nối dòng "(Huỷ nghiệm thu dd/MM/yyyy: lý do)" vào ghi chú cũ; tổng dài quá <see cref="MaxNote"/>
    /// thì cắt bớt ghi chú cũ (giữ phần đầu) để dòng huỷ luôn còn.
    /// </summary>
    public static string UnacceptNote(string? note, DateOnly on, string reason)
    {
        var line = $"(Huỷ nghiệm thu {on:dd/MM/yyyy}: {reason})";
        if (line.Length > MaxNote) line = line[..MaxNote];
        if (string.IsNullOrWhiteSpace(note)) return line;
        var room = MaxNote - line.Length - 1;
        if (room <= 0) return line;
        var head = note.Length > room ? note[..room].TrimEnd() : note;
        return $"{head}\n{line}";
    }
}
