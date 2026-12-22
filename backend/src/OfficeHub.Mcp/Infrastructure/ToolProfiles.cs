namespace OfficeHub.Mcp.Infrastructure;

public static class ToolProfiles
{
    public const string QueryKey = "profile";
    public const string Chat = "chat", Meeting = "meeting", Task = "task";

    public static readonly IReadOnlySet<string> ChatWrites = new HashSet<string>(StringComparer.Ordinal)
    {
        "send_chat_message", "mark_chat_read", "create_task", "comment_task", "update_task", "update_task_status", "book_meeting_room", "cancel_meeting", "go_to",
    };

    public static readonly IReadOnlySet<string> MeetingWrites = new HashSet<string>(StringComparer.Ordinal)
    {
        "speak_in_meeting", "pass_turn", "assign_turn", "create_task", "present_markdown", "present_document", "stop_presenting",
    };

    public static readonly IReadOnlySet<string> TaskExcluded = new HashSet<string>(StringComparer.Ordinal)
    {
        "speak_in_meeting", "pass_turn", "assign_turn", "get_my_meeting",
        "list_chats", "read_chat", "send_chat_message", "mark_chat_read",
        "approve_request", "reject_request", "cancel_my_request",
        "check_in_out", "register_overtime", "submit_attendance_correction", "submit_leave_request",
    };

    public static string? Parse(string? value) => value?.Trim().ToLowerInvariant() switch
    {
        Chat => Chat,
        Meeting => Meeting,
        Task => Task,
        _ => null,
    };

    public static bool Allows(string? profile, string name, bool readOnly) => profile switch
    {
        Chat => readOnly || ChatWrites.Contains(name),
        Meeting => readOnly || MeetingWrites.Contains(name),
        Task => !TaskExcluded.Contains(name),
        _ => true,
    };

    public const string CodeModeKey = "codemode";
    public const string SearchTools = "search_tools", Execute = "execute";

    public static readonly IReadOnlySet<string> CodeModeTools = new HashSet<string>(StringComparer.Ordinal) { SearchTools, Execute };

    public static readonly IReadOnlySet<string> DirectReads = new HashSet<string>(StringComparer.Ordinal) { "view_attachment" };

    public static bool IsCodeMode(string? value) => value?.Trim().ToLowerInvariant() is "1" or "true";

    public static bool Listed(string? profile, bool codeMode, string name, bool readOnly)
    {
        if (CodeModeTools.Contains(name)) return codeMode;
        if (!Allows(profile, name, readOnly)) return false;
        return !codeMode || !readOnly || DirectReads.Contains(name);
    }

    public static bool CallableInExecute(string? profile, string name, bool readOnly) =>
        readOnly && !CodeModeTools.Contains(name) && !DirectReads.Contains(name) && Allows(profile, name, readOnly);
}
