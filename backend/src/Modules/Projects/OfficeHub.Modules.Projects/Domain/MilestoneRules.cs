namespace OfficeHub.Modules.Projects.Domain;

public static class MilestoneRules
{
    public const int MaxNote = 1000;
    public const int MaxListedTasks = 10;

    public static bool OpenTasksBlock(int openCount, bool force) => openCount > 0 && !force;

    public static string OpenTasksMessage(int openCount) => $"Mốc còn {openCount} việc chưa xong";

    public static string ForcedSuffix(int openCount) => $"(Nghiệm thu khi còn {openCount} việc chưa xong)";

    public static string? AcceptNote(string? note, int openCount)
    {
        if (openCount <= 0) return note is { Length: > MaxNote } ? note[..MaxNote] : note;
        var suffix = ForcedSuffix(openCount);
        if (string.IsNullOrWhiteSpace(note)) return suffix;
        var room = MaxNote - suffix.Length - 1;
        var head = note.Length > room ? note[..room].TrimEnd() : note;
        return $"{head}\n{suffix}";
    }
    public const int MaxUnacceptReason = 500;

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
