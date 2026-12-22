namespace OfficeHub.Modules.Chat.Domain;

public static class ChatGroupRules
{
    public const int GroupAvatarSide = 256;

    public static bool IsAvatarType(string contentType) => ChatRules.IsScreenImage(contentType);

    public static string AvatarKey(Guid conversationId, Guid fileId) => $"chat/avatars/{conversationId:N}/{fileId:N}.jpg";

    public static string? TitleError(string? title) =>
        string.IsNullOrWhiteSpace(title) ? "Nhập tên nhóm"
        : title.Trim().Length > ChatRules.MaxGroupTitleLength ? $"Tên nhóm tối đa {ChatRules.MaxGroupTitleLength} ký tự"
        : null;

    public static Guid? InitialOwner(Guid? createdBy, IEnumerable<(Guid UserId, DateTimeOffset JoinedAt)> members)
    {
        var list = members.ToList();
        if (createdBy is { } c && list.Any(m => m.UserId == c)) return c;
        return Earliest(list);
    }

    public static Guid? Earliest(IEnumerable<(Guid UserId, DateTimeOffset JoinedAt)> members) =>
        members.OrderBy(m => m.JoinedAt).ThenBy(m => m.UserId).Select(m => (Guid?)m.UserId).FirstOrDefault();

    public static (Guid? Owner, string? Error) NextOwner(IReadOnlyCollection<(Guid UserId, DateTimeOffset JoinedAt)> remaining, Guid? requested)
    {
        if (remaining.Count == 0) return (null, null);
        if (requested is { } r && r != Guid.Empty)
            return remaining.Any(m => m.UserId == r) ? (r, null) : (null, "Người nhận quyền chủ nhóm phải là thành viên còn lại của nhóm");
        return (Earliest(remaining), null);
    }

    public static string AvatarChangedText(string actor) => $"{actor} đã đổi ảnh nhóm";
    public static string AvatarRemovedText(string actor) => $"{actor} đã gỡ ảnh nhóm";
    public static string TitleChangedText(string actor, string title) => $"{actor} đã đổi tên nhóm thành \"{title}\"";
    public static string OwnerLeftText(string actor, string newOwner) => $"{actor} đã rời nhóm · {newOwner} là chủ nhóm mới";
}
