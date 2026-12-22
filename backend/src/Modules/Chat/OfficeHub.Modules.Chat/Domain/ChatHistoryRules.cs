namespace OfficeHub.Modules.Chat.Domain;

public static class ChatHistoryRules
{
    public static bool CanClear(ConversationType type, Guid me, Guid? ownerId, bool isHr) => type switch
    {
        ConversationType.Direct => true,
        ConversationType.Group => ownerId is { } o && o == me,
        _ => isHr,
    };

    public static bool IsVisible(long seq, long? clearedSeq) => clearedSeq is not { } c || seq > c;

    public static string ClearedText(string actor) => $"{actor} đã xoá lịch sử trò chuyện";

    public const string ForbiddenMessage = "Bạn không có quyền xoá lịch sử hội thoại này";
}
