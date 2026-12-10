namespace OfficeHub.Modules.Chat.Domain;

/// <summary>
/// Xoá lịch sử trò chuyện (TEST-287, chủ dự án chốt 2026-12-10): xoá MỀM theo mốc <c>Seq</c>, áp dụng cho mọi thành viên.
/// Quyền: 1-1 → một trong hai người; nhóm → chỉ chủ nhóm (<c>OwnerId</c>); kênh phòng / Toàn văn phòng → HR.
/// Người không xem được hội thoại bị chặn trước đó (404) — hàm này chỉ xét người đã xem được.
/// </summary>
public static class ChatHistoryRules
{
    public static bool CanClear(ConversationType type, Guid me, Guid? ownerId, bool isHr) => type switch
    {
        ConversationType.Direct => true,
        ConversationType.Group => ownerId is { } o && o == me,
        _ => isHr,
    };

    /// <summary>Tin còn hiện sau mốc xoá (<paramref name="clearedSeq"/> null = chưa xoá).</summary>
    public static bool IsVisible(long seq, long? clearedSeq) => clearedSeq is not { } c || seq > c;

    public static string ClearedText(string actor) => $"{actor} đã xoá lịch sử trò chuyện";

    public const string ForbiddenMessage = "Bạn không có quyền xoá lịch sử hội thoại này";
}
